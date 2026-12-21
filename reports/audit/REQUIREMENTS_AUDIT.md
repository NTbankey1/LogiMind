# Requirements & Policy A Audit — LogiMind

> Audit date: 2026-12-21 (audit snapshot)
> **Cập nhật P3:** frontend hiện dùng TypeScript strict (`App.tsx`, `services/api.ts`), 15 Vitest test, 10 Playwright E2E; xem [POST_AUDIT_IMPROVEMENTS.md](POST_AUDIT_IMPROVEMENTS.md).
> Sources: `docs/requirements.md`, `docs/mathematical-model.md`, `docs/data-dictionary.md`, `docs/api-contract.md`, `docs/decisions/0004-allocation-policy-a.md`.
> Policy A was **not** changed. No mathematical rule was altered to make tests pass.

## 1. Policy A verification summary

| # | Question | Verified answer | Evidence |
| :--- | :--- | :--- | :--- |
| 1 | May one order be assigned to multiple warehouses? | No. Exactly one warehouse per order (`sum_j x_ij = 1`). | `milp/constraints.py`; `result.verify` rejects missing/extra orders; `tests/algorithms/test_constraints.py`, `test_milp.py` |
| 2 | May one warehouse handle multiple orders? | Yes, up to `capacity_orders`; each order consumes exactly 1 capacity slot. | `constraints.py` capacity row; `result.verify` count; `tests/algorithms/test_constraints.py::test_capacity` |
| 3 | How is inventory updated/consumed? | Per SKU per warehouse; each assigned order deducts `items[sku]` from the chosen warehouse; remaining stock reported in `diagnostics.remaining_stock`. | `greedy.py`, `constraints.py`, `result.verify`; `tests/algorithms/test_policy_a_edge_cases.py` |
| 4 | Is capacity measured in orders or item units? | Orders (`capacity_orders`); product quantities only appear in stock constraints. | `constraints.py`, `result.verify`; `docs/data-dictionary.md` §5 |
| 5 | Where do shipping costs come from? | Dataset `orders[].shipping_costs[warehouse_id]`, cost of the whole order; missing key = unavailable route (not zero). | `allocator.eligible`, `objective.py`, `result.verify`, validator; `edge_unavailable_route.json` |
| 6 | How are ineligible orders handled? | No order may be left unassigned under Policy A. An order with no eligible warehouse makes the instance `INFEASIBLE` (`NO_ELIGIBLE_WAREHOUSE`). | `milp/model.py` (`None` model), `solver.py`; `test_zero_capacity_is_infeasible`, `test_missing_route_is_infeasible` |
| 7 | What is returned when no complete allocation exists? | `INFEASIBLE` only with proof (solver status 2 or no eligible warehouse); `shipping_cost`/`objective_value` = `null`, `allocations` = `[]`; timeout without incumbent = `NO_SOLUTION_FOUND`; baseline failure = `NO_SOLUTION_FOUND` (`BASELINE_FAILED`), never `INFEASIBLE`. | `solver.py`, `greedy.py`, `result.py`, `backend/services.py`; timeout/infeasible tests |
| 8 | Do Baseline and MILP follow the same Policy A? | Yes. Same canonical validator, same candidate rule `E`, same `verify()` invariant checker; Baseline is deterministic greedy for comparison, MILP computes the optimum. | shared `optimizer.optimize`, `allocator.eligible`, `result.verify`; randomized oracle test |

## 2. Requirement traceability matrix

Status vocabulary: `VERIFIED`, `IMPLEMENTED_NOT_VERIFIED`, `PARTIAL`, `MISSING`, `CONTRADICTORY`.
All `CONTRADICTORY` documentation issues found in this audit were resolved in the docs (see [DOCUMENTATION_AUDIT.md](DOCUMENTATION_AUDIT.md)).

| Requirement | Documentation | Source code | Test | Status |
| :--- | :--- | :--- | :--- | :--- |
| Policy A: full fulfillment, one warehouse per order, no split, no unassigned penalty | `requirements.md` §2/§6; `mathematical-model.md` §3 | `algorithms/milp/constraints.py`, `result.py`, `baseline/greedy.py` | `test_constraints.py`, `test_milp.py`, `test_policy_a_edge_cases.py` | VERIFIED |
| Capacity measured in orders (`capacity_orders`) | `requirements.md` §2; `data-dictionary.md` §5 | `constraints.py`, `result.verify` | `test_constraints.py`, `test_policy_a_edge_cases.py`, E2E | VERIFIED |
| Per-SKU inventory at each warehouse; complete inventory map required | `data-dictionary.md` §4.2; `requirements.md` §4 | `scripts/validate_dataset.py`, `constraints.py`, `result.verify` | `tests/test_datasets.py` (missing inventory fails), solver tests | VERIFIED |
| Omitted route in `shipping_costs` means unavailable, not zero | `data-dictionary.md` §4.3; `requirements.md` §4 rule 6 | `baseline/allocator.py::eligible`, `objective.py`, `result.verify` | `tests/test_datasets.py::test_missing_route_is_valid`; `edge_unavailable_route`; `test_missing_route_is_infeasible` | VERIFIED |
| Objective = total shipping cost only; `shipping_cost == objective_value` | `mathematical-model.md` §3.1 | `milp/objective.py`, `result.py` | `test_objective.py`, E2E workflow | VERIFIED |
| Baseline order: sort `order_id` ascending, choose min `(shipping_cost, warehouse_id)` | `mathematical-model.md` §5; `requirements.md` FR03 | `baseline/greedy.py` | `test_baseline.py`, `test_policy_a_edge_cases.py::test_baseline_sorts_order_ids_and_warehouse_ids_deterministically` | VERIFIED |
| Baseline failure is not infeasibility proof; returns `NO_SOLUTION_FOUND` + `BASELINE_FAILED` | `mathematical-model.md` §5/§8.3; `requirements.md` §6 (updated) | `greedy.py` | `test_baseline.py::test_failure_not_proof`; `test_baseline_failure_is_not_infeasibility_proof`; API test | VERIFIED |
| MILP model: binary vars on eligible pairs, order/capacity/stock constraints, bounds, integrality | `mathematical-model.md` §2–§3 | `milp/model.py`, `constraints.py`, `objective.py` | `test_milp.py`, randomized oracle comparison (150 cases), benchmark | VERIFIED |
| Solver status mapping: `OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `NO_SOLUTION_FOUND`, `ERROR` | `api-contract.md` §5; `requirements.md` §6 | `milp/solver.py` | `test_policy_a_edge_cases.py`: timeout without/with incumbent, unbounded, fractional/missing solution | VERIFIED |
| `INFEASIBLE` only with proof; timeout never becomes `INFEASIBLE` | `requirements.md` §6; `testing-strategy.md` §4 EDGE-08/10 | `solver.py`, `services.py` | timeout tests, API timeout mapping test, infeasible fixtures | VERIFIED |
| Independent result verification (all orders, one warehouse, stock, capacity, recomputed cost) | `mathematical-model.md` §9; `requirements.md` FR05 | `result.verify()` used for every success payload | `test_constraints.py`, `test_policy_a_edge_cases.py::test_verify_rejects...`, E2E workflow recomputes from DB | VERIFIED |
| Dataset schema (JSON Schema Draft 2020-12) + semantic validation, booleans rejected, policy B rejected | `data-dictionary.md` §6; `requirements.md` §4 | `scripts/validate_dataset.py`, `data/schema/dataset.schema.json` | `tests/test_datasets.py` (60 tests) | VERIFIED |
| Generator deterministic & feasible-by-construction | `data/README.md`; `requirements.md` §2 | `scripts/generate_dataset.py` | `tests/test_datasets.py::TestDatasetGenerator` (including byte-identical CLI) | VERIFIED |
| Exhaustive feasibility oracle returns `FEASIBLE`/`INFEASIBLE`/`UNKNOWN`/`INVALID` | `data-dictionary.md` §7 | `scripts/check_feasibility.py` | `tests/test_datasets.py::TestFeasibilityChecker`; 10/10 fixtures match declared status | VERIFIED |
| FR01 input/load dataset with field-level errors | `requirements.md` §5 | API inline/stored dataset + TV2 validator | `tests/integration/test_backend_extended.py` (invalid inline 400 details, valid inline stored) | VERIFIED |
| FR02 view dataset before run | `requirements.md` §5 | `src/frontend` Dashboard/Warehouses/Orders + `GET /datasets` | Browser check: 10 datasets listed, warehouses/orders rendered; API tests | VERIFIED |
| FR03 run Baseline | `requirements.md` §5 | `algorithms/baseline`, API `/run` + `/compare`, UI algorithm selector | `test_baseline.py`, API tests, browser compare | VERIFIED |
| FR04 run MILP with Policy A model and time limit | `requirements.md` §5 | `algorithms/milp`, API `/run` + `/compare` | `test_milp.py`, edge-case tests, benchmark | VERIFIED |
| FR05 independent verification | `requirements.md` §5 | `result.verify`, E2E test independent recomputation | `test_constraints.py`, E2E workflow | VERIFIED |
| FR06 display result only as valid if complete & constraint-compliant | `requirements.md` §5 | `result.py` only returns allocations for `OPTIMAL`/`FEASIBLE` after `verify()`; UI displays status/reason/allocations | Solver tests, API tests, browser result check | VERIFIED |
| FR07 compare on same original data, same Policy A; distinguish baseline failure | `requirements.md` §5 | `services.compare_algorithms`; frontend compare view | `tests/integration/test_backend_extended.py`, `tests/e2e/test_e2e_workflow.py`, browser compare | VERIFIED |
| FR08 save input, config, solution, status, metrics and read back | `requirements.md` §5 | `db.py` datasets/allocation_runs/allocation_results + `GET /runs`, `/runs/{id}`; frontend History | `tests/integration/test_database.py`, `test_backend_extended.py`, browser History | VERIFIED |
| Comparison percent only when both have complete valid solutions and baseline cost > 0 | `requirements.md` §7 | `services.compare_algorithms` | API tests compare; benchmark report; frontend Compare | VERIFIED |
| Empty order set handled without division by zero | `requirements.md` §4 rule 8 (updated) | Canonical schema requires `minItems: 1`; validator returns `VALIDATION_ERROR` | `test_empty_dataset_is_validation_error_not_crash` | VERIFIED |
| Deterministic algorithms (same input -> same result) | `requirements.md` §2; `mathematical-model.md` §5/§8.6 | baseline deterministic; HiGHS deterministic with fixed options | deterministic tests; `test_no_mutation` | VERIFIED |
| `parameters.seed` accepted/validated | `api-contract.md` §4.4 | `validate_run_request`; no RNG used | `test_request_validation_errors` | VERIFIED |
| Warehouse scale in requirements vs fixtures/generator | `requirements.md` §2 (updated: `>= 1`, typical 2–3, fixtures 4/8) | generator accepts `>= 1`; `sample_medium` 4, `sample_large` 8 | `TestDatasetGenerator`; `data/README.md` | VERIFIED (doc aligned) |
| Money unit field | `requirements.md` §4 + `data-dictionary.md` §5 (updated: schema v1.0 has no `money_unit`; recorded in description/metadata prose) | canonical schema unchanged | schema validation tests | VERIFIED (documented constraint) |
| Status vocabulary consistent across docs/API/UI | `requirements.md` §6, `api-contract.md` §5 (updated to 5 statuses + reason codes) | `solver.py`, `greedy.py`, `services.py`, `api.py`, UI | API/UI tests and browser check | VERIFIED |
| Frontend covers dataset selection, run, algorithm choice, results, unassigned display, cost, compare, errors, history | `requirements.md` §5; `api-contract.md` §4 | `src/frontend/src/main.jsx`, `services/api.js` | Build + browser MCP manual E2E (compare + history); API integration tests | VERIFIED (manual browser; no automated browser test) |
| TypeScript frontend | Not required by requirements; roadmap item | JSX only | — | PARTIAL (documented limitation) |
| Automated browser E2E (Playwright) | Roadmap/testing-strategy future item | Not implemented | — | MISSING (documented limitation) |
| User authentication / rate limiting | Out of academic scope | Not implemented | — | MISSING (documented limitation) |

## 3. Policy A contradictions resolved

1. `requirements.md` previously used proposed field names (`capacity`, `stock`, `quantity`) and mentioned `money_unit`, while the canonical schema uses `capacity_orders`, `inventory`, `items`, `shipping_costs`. Updated requirements to the canonical field table and documented that schema v1.0 has no separate money-unit field.
2. `requirements.md` listed `BASELINE_FAILED` as a status while the API contract and implementation use `status = NO_SOLUTION_FOUND` with `termination_reason = BASELINE_FAILED`. Updated requirements and mathematical-model pseudocode to the unified vocabulary.
3. Requirements stated 2–3 warehouses while fixtures/generator support 1+ and include 4/8-warehouse benchmarks. Updated requirements to reflect actual supported/tested scope without changing fixtures or generator.
4. Requirements item 8 (empty dataset) was updated to match canonical schema's `minItems: 1` rejection with `VALIDATION_ERROR` (no allocation run, no divide-by-zero).
