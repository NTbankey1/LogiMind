# Backend, API & Database Audit — LogiMind

> Audit date: 2026-12-21
> Scope: `src/logimind/backend/{api,services,db,config,main,schemas}.py`, `docs/api-contract.md`, `tests/test_backend_api.py`, `tests/integration/`, `tests/e2e/`.

## 1. Endpoints audited

| Method | Path | Implementation | HTTP behavior |
| :--- | :--- | :--- | :--- |
| GET | `/api/v1/health` | `api.health_check` | `200` envelope with `status: UP`, `version: 0.1.0`, `solver_backend: logimind.algorithms`, `database: connected/initialized` |
| GET | `/api/v1/datasets` | `api.get_datasets` -> `db.list_datasets` | `200` metadata list |
| GET | `/api/v1/datasets/{id}` | `api.get_dataset_detail` -> `db.get_dataset_by_id` | `200` canonical dataset; `404 NOT_FOUND` if missing (changed from 400) |
| GET | `/api/v1/runs` | `api.get_runs` -> `db.list_runs` | `200` newest-first history, optional `dataset_id`, `limit` 1..200; `400 VALIDATION_ERROR` outside range |
| GET | `/api/v1/runs/{run_id}` | `api.get_run_detail` -> `db.get_run` | `200` full run + allocations; `404 NOT_FOUND` if missing |
| POST | `/api/v1/allocations/run` | `api.run_allocation` | `200` OPTIMAL/FEASIBLE/NO_SOLUTION_FOUND; `422 INFEASIBLE`; `400 VALIDATION_ERROR`; `500 SOLVER_ERROR` |
| POST | `/api/v1/allocations/compare` | `api.compare_allocation` | `200` compare payload with baseline/milp/comparison; `400` validation errors |

Envelope format is consistent: `{success, data, message, timestamp}` or `{success: false, error: {code, message, details}, timestamp}`. Timestamps are ISO-8601 UTC (`Z`).

## 2. Bugs and gaps found and fixed

| ID | Severity | Finding | Root cause / impact | Fix |
| :--- | :--- | :--- | :--- | :--- |
| BE-001 | P0 | `POST /allocations/run` with an invalid inline dataset returned HTTP 500 and could upsert before validation. | `upsert_dataset()` was called before `optimize()` validation; malformed payload caused `KeyError`, and the endpoint could persist data before validating. | Validate through `optimize()` first; return `400 VALIDATION_ERROR` with field details from validator diagnostics; upsert inline dataset only after validation passes; save run only for validated datasets. Verified: malformed inline -> 400, dataset count unchanged, no runs saved. |
| BE-002 | P0 | `POST /allocations/compare` accepted invalid inline datasets and returned `200` with both sides `ERROR`. | Compare lacked upfront dataset validation. | Call `validate_dataset_payload()` before solving/persisting; return `400 VALIDATION_ERROR`; verified invalid inline compare -> 400, no runs persisted. |
| BE-003 | P1 | Runs were persisted but there was no endpoint to read history back; FR08 read-back incomplete; frontend History was browser-session-only. | Missing history read API. | Added `GET /api/v1/runs` (filter/limit) and `GET /api/v1/runs/{run_id}`; added `db.list_runs`/`db.get_run`; documented in API contract; wired frontend History page. |
| BE-004 | P1 | `/allocations/compare` did not persist its two runs. | Compare only returned payload; run history incomplete for the UI's primary path. | Persist both baseline and MILP runs in `api.compare_allocation` after validation; verified 2 rows appear in history and detail matches response. |
| BE-005 | P1 | `db.get_connection` used `with sqlite3.Connection` which commits/rolls back but does **not** close the connection. | Connection leak per request. | Replaced with `@contextmanager get_connection` that commits on success, rolls back on error, and always closes; added rollback/close tests. |
| DB-001 | P1 | Missing uniqueness/index/CHECK constraints on allocation results and runs. | Duplicate order rows per run possible; no index for history queries; negative cost possible via direct SQL. | Added unique index `(run_id, order_id)`, indexes on `(dataset_id, created_at)` and `(created_at)`, CHECK `shipping_cost >= 0`; tested rollback on duplicate order and negative cost, FK cascade and enforcement. |
| DB-002 | P1 | `upsert_dataset` raised raw `KeyError` for malformed direct input. | Poor error contract for persistence layer. | Explicit type/required-field validation with `TypeError`/`ValueError`; tested. |
| BE-006 | P2 | `GET /datasets/{id}` returned 400 for unknown dataset; inconsistent with REST not-found semantics. | Status mapping. | Returns `404 NOT_FOUND`; contract updated; `POST /allocations/run` with unknown stored dataset remains `400 VALIDATION_ERROR` per existing contract test. |
| API-001 | P2 | Compare payload omitted `diagnostics`; contract examples used stale `termination_reason: COMPLETED`. | Clients could not see solver evidence; contract drifted. | Include `diagnostics` in each compare side; contract updated with actual reason codes and diagnostics description. |
| CODE-001 | P2 | `src/logimind/backend/schemas.py` was empty. | Dead/empty file flagged in initial audit. | Populated with TypedDict contract definitions (documentation/types; runtime validation remains canonical validator). |

## 3. Request & response validation

- Body parsing requires a JSON object (`_parse_json_object`); invalid JSON/non-object -> `400 VALIDATION_ERROR`.
- Exactly one of `dataset_id` / `dataset` required (both endpoints).
- `algorithm` must be `BASELINE` or `MILP` for `/run`.
- `parameters` must be an object if present; `time_limit_seconds` must be a positive finite number and not boolean; `seed` must be an integer and not boolean.
- Inline and stored datasets are validated with the canonical TV2 validator (`validate_dataset_payload`), so Policy A schema/semantic errors (missing fields, unknown SKU/warehouse, negative/NaN costs, Policy B fields, duplicate IDs) produce 400 with details.
- Successful `OPTIMAL`/`FEASIBLE` payloads always come from `result.verify()` so allocations cover every order exactly once, respect routes/capacity/stock, and total cost is recomputed.
- Solver status/timeout mapping: verified by `test_solver_timeout_mapping_never_becomes_infeasible` and optimizer tests (`NO_SOLUTION_FOUND` for timeout without solution; `FEASIBLE` with incumbent; `INFEASIBLE` only from proof).
- Storage: `POST /allocations/run` saves valid runs (including `INFEASIBLE`/`NO_SOLUTION_FOUND`/solver `ERROR` results) and the dataset for valid inline payloads; validation errors do not mutate the datasets table. `/compare` saves both runs. `allocation_runs`/`allocation_results` writes happen in one transaction per run.

## 4. Database layer audit

| Aspect | Implementation / verification |
| :--- | :--- |
| Engine | SQLite via stdlib `sqlite3` directly (**no SQLAlchemy/SQLModel/ORM**), file path from `LOGIMIND_DB_PATH` or `data/logimind_backend.sqlite3` (ignored by Git). |
| Schema | `schema_migrations(version PK, applied_at)`, `datasets(dataset_id PK, ... payload_json)`, `allocation_runs(run_id PK, dataset_id, policy, algorithm, status, termination_reason, parameters_json, summary_json, warehouse_utilization_json, diagnostics_json, created_at)`, `allocation_results(id PK AUTOINCREMENT, run_id FK -> allocation_runs ON DELETE CASCADE, order_id, warehouse_id, shipping_cost REAL CHECK >= 0)`. |
| Constraints/indexes | Foreign keys enabled per connection (`PRAGMA foreign_keys = ON`); unique index `(run_id, order_id)`; indexes for dataset+created and created; busy_timeout 5000 ms. |
| Transactions | Context manager commits on normal exit, rolls back on exception; duplicate allocation violation rolls back the whole run row; tested. |
| Connection lifecycle | Short-lived connection per operation; always closed in `finally`; tested with `ProgrammingError` after context exit. |
| Migration strategy | Idempotent `CREATE TABLE/INDEX IF NOT EXISTS` executed in `init_db`; version 1 recorded once in `schema_migrations`; re-running `init_db` is tested idempotent. Seed datasets loaded from `data/samples/`. |
| Persistence round-trip | `save_run` -> `get_run` preserves parameters, summary, utilization, allocations, diagnostics; `list_runs` returns summary fields; tested in `tests/integration/test_database.py` and E2E. |
| Concurrency | SQLite timeout 30s + busy_timeout 5s; no WAL mode. Fine for local academic single-user deployment; not load-tested (documented limitation). |

## 5. Verification evidence

- `tests/test_backend_api.py`: 3 original contract tests pass (health/datasets/compare/infeasible/missing dataset).
- `tests/integration/test_backend_extended.py`: 11 tests (invalid inline run, valid inline run/history, inline compare persistence, compare invalid, request validation matrix, 422 infeasible persistence, baseline failure, 404/limit, history filter/limit, timeout mapping, health metadata).
- `tests/integration/test_database.py`: 10 tests (idempotent init, close/rollback, round-trip, duplicate allocation rollback, FK cascade/enforcement, negative cost rejection, upsert, malformed upsert, list filter/limit).
- `tests/e2e/test_e2e_workflow.py`: 3 tests covering full workflow and DB read-back.
- Live server verification: Uvicorn + Vite proxy requests for health/datasets/compare/runs/invalid inline (400) all matched contract; browser MCP run produced persisted history rows.

## 6. Remaining limitations

- No authentication/authorization, rate limiting, or per-user tenancy (out of academic scope).
- Request validation is manual (FastAPI `Request` + canonical validator), not Pydantic request models; OpenAPI request schema is therefore generic.
- Synchronous solver call blocks the worker for up to `time_limit_seconds` (default 30s); deployment should run with bounded concurrency.
- Inline dataset with an existing `dataset_id` overwrites that stored dataset (upsert behavior). This is intentional upsert semantics but should be reviewed if multi-user usage is added.
- No concurrency/load tests.
