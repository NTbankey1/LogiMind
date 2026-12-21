# Repository Map — LogiMind

> Audit date: 2026-12-21
> Branch at audit: `feat/integration-audit` (baseline commit `b1ab218`; audit changes were later committed as `90bd9f6` and merged into `main` via PR #21, merge commit `3d25607`). Current follow-up: `fix/post-audit-improvements`.
> Repository: `https://github.com/NTbankey1/LogiMind`

## 1. Actual repository structure

```text
LogiMind/
├── .github/
│   ├── ISSUE_TEMPLATE/{bug_report,feature_request,task}.md
│   ├── pull_request_template.md
│   └── workflows/ci.yml                    # hygiene, TV2, lint+pytest, frontend build
├── data/
│   ├── README.md
│   ├── legacy/benchmark_data.json          # legacy prototype input, NOT Policy A
│   ├── samples/*.json                      # 10 canonical Policy A fixtures
│   └── schema/dataset.schema.json          # JSON Schema Draft 2020-12, v1.0
├── docs/
│   ├── api-contract.md, architecture.md, data-dictionary.md,
│   │   mathematical-model.md, requirements.md, testing-strategy.md,
│   │   integration-guide.md, project-overview.md, glossary.md, index.md
│   ├── decisions/0001..0005 + README.md    # ADRs
│   ├── project-management/                 # status, tracker, plans, cleanup record
│   ├── audit/                              # historical 2026-12-07 audit + ui-demo (updated 2026-12-22)
│   └── reference/project-analysis.docx
├── reports/
│   ├── optimization/{benchmark.py,benchmark.md,benchmark_results.json}
│   └── audit/                              # this audit
├── scripts/
│   ├── validate_dataset.py                 # canonical schema + semantic validator
│   ├── generate_dataset.py                 # deterministic feasible generator
│   ├── check_feasibility.py                # exhaustive small-instance oracle
│   └── validate_orders.py                  # legacy nearest-warehouse prototype
├── src/
│   ├── logimind/
│   │   ├── algorithms/
│   │   │   ├── optimizer.py                # optimize() + validate_dataset()
│   │   │   ├── result.py                   # independent verify() + result payload
│   │   │   ├── baseline/{allocator,greedy}.py
│   │   │   └── milp/{model,constraints,objective,solver}.py
│   │   └── backend/
│   │       ├── api.py                      # FastAPI router /api/v1
│   │       ├── services.py                 # request/dataset validation + run/compare
│   │       ├── db.py                       # SQLite schema + persistence + history
│   │       ├── config.py                   # paths + LOGIMIND_DB_PATH
│   │       ├── main.py                     # app, lifespan, CORS
│   │       └── schemas.py                  # TypedDict contract documentation
│   └── frontend/
│       ├── index.html, package.json, tsconfig.json, vite.config.js, vitest.config.js, playwright.config.js
│       ├── e2e/                              # 10 Playwright E2E tests + deterministic runner
│       └── src/{main.tsx, App.tsx, types.ts, index.css, api.ts, pages/, components/, utils/} + 11 Vitest tests
├── tests/
│   ├── algorithms/                         # 54 solver tests
│   ├── integration/                        # 21 API/DB tests
│   ├── e2e/test_e2e_workflow.py            # 3 workflow tests
│   ├── test_backend_api.py                 # 3 original contract tests
│   └── test_datasets.py                    # 60 TV2 dataset tests
├── pyproject.toml, README.md, CLAUDE.md, CONTRIBUTING.md, CHANGELOG.md, LICENSE
└── .editorconfig, .gitattributes, .gitignore, .env.example
```

Tracked files before the audit: 120. The working tree also contains local ignored
artifacts (`data/logimind_backend.sqlite3`, `__pycache__/`, `src/frontend/dist/`,
`src/frontend/node_modules/`, `.venv/`, caches) that are not tracked.

## 2. Module responsibilities

| Module | Responsibility | Primary dependencies |
| :--- | :--- | :--- |
| `data/schema/dataset.schema.json` | Machine-readable Policy A dataset contract | — |
| `data/samples/` | 10 canonical fixtures (8 feasible, 2 infeasible) | schema |
| `scripts/validate_dataset.py` | Structural JSON Schema + semantic Policy A validation | `jsonschema` |
| `scripts/generate_dataset.py` | Deterministic feasible-by-construction generator | validator |
| `scripts/check_feasibility.py` | Exhaustive DFS feasibility oracle for small instances | validator |
| `scripts/validate_orders.py` | Legacy prototype (Euclidean nearest warehouse, not Policy A) | stdlib |
| `logimind.algorithms.optimizer` | Public `optimize(dataset, algorithm, time_limit)`; loads/caches TV2 validator | validator, baseline, MILP |
| `logimind.algorithms.baseline` | Deterministic greedy: orders sorted by `order_id`, min `(cost, warehouse_id)` | allocator, result |
| `logimind.algorithms.milp` | Binary assignment MILP via `scipy.optimize.milp`/HiGHS | SciPy, baseline allocator |
| `logimind.algorithms.result` | Independent `verify()` of all Policy A invariants; builds API payload | stdlib |
| `logimind.backend.api` | Route handlers, JSON envelopes, HTTP status mapping | FastAPI, services, db |
| `logimind.backend.services` | Request/dataset validation, single run, comparison | optimizer, validator |
| `logimind.backend.db` | SQLite schema, transactions, dataset upsert, run/allocation persistence, history reads | `sqlite3` |
| `src/frontend` | React + Vite dashboard: dataset/warehouse/order views, optimization run, reports, history | Backend `/api/v1` |
| `tests/` | Dataset, solver, API, database, end-to-end verification | pytest, unittest, TestClient |
| `.github/workflows/ci.yml` | CI for hygiene, TV2, full Python tests/lint, frontend build | — |

## 3. Data flow

```text
dataset JSON (data/samples or inline request)
  -> scripts/validate_dataset.py (schema + semantic Policy A)
  -> logimind.algorithms.optimize(dataset, algorithm, time_limit)
       -> BASELINE: greedy (sorted order_id; min cost, warehouse tie-break)
       -> MILP: candidates E -> binary x on E -> order/capacity/stock constraints
            -> scipy.optimize.milp (HiGHS)
       -> logimind.algorithms.result.verify() (independent invariant check)
  -> backend payload (run_id, status, termination_reason, summary, allocations,
                      warehouse_utilization, diagnostics)
  -> backend/db.py: upsert inline dataset (valid only), save allocation_runs +
                    allocation_results in one transaction
  -> FastAPI JSON envelope -> React UI (compare/single run, reports, history)
  -> GET /api/v1/runs and /runs/{run_id} read persisted history back
```

## 4. Incomplete, legacy, or suspicious items

| Item | Assessment |
| :--- | :--- |
| `scripts/validate_orders.py` + `data/legacy/benchmark_data.json` | Legacy demonstration, intentionally not Policy A; preserved and excluded from solver/API inputs. |
| `src/logimind/algorithms/optimizer.py` validator loading | Loads `scripts/validate_dataset.py` by repository path (cached). Works in repository checkout/editable install; a non-editable wheel outside a checkout would not find it. Documented limitation (P3). |
| `src/logimind/backend/schemas.py` | Was 0 bytes; now contains TypedDict contract definitions (not used for runtime validation; canonical validator is the runtime check). |
| `src/frontend/` tests | No unit/component test runner or TypeScript; only Vite build and manual browser verification. |
| `docs/audit/ui-demo/` | Screenshots/video re-captured 2026-12-22 on the integrated React 19 + Tailwind UI (22 desktop/mobile screenshots, `demo.mp4`, `ui-check-report.json`; tái lập bằng `npm --prefix src/frontend run demo:capture`). |
| `docs/audit/initial-audit.md`, `final-audit-report.md`, `test-results.md` | Historical 2026-12-07 documents; marked as historical and linked to current `reports/audit/`. |
| `docs/reference/project-analysis.docx` | Binary academic reference; not parsed/audited. |
| Ruff on `tests/` and `scripts/` | Legacy style warnings remain in originally committed tests/scripts; new tests and all `src/` are lint-clean. |
| `src/frontend/dist/` | Build output present locally and ignored by Git; not tracked. |
| `data/logimind_backend.sqlite3` | Local generated DB; ignored by `.gitignore`, not tracked; tests use temporary DBs. |
