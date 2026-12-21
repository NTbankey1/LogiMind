# Testing Report — LogiMind

> Date: 2026-12-21
> Scope: initial deep audit on `feat/integration-audit` at `90bd9f6` (merged into `main` via PR #21, merge commit `3d25607`). The results in this report are for that commit. Post-audit additions (152 pytest tests, 10 Playwright browser tests) are reported in [POST_AUDIT_IMPROVEMENTS.md](POST_AUDIT_IMPROVEMENTS.md).
> Environment: Linux 7.3.9-300.fc45.x86_64, Python 3.15.2 in local `.venv` (CI targets Python 3.10), Node.js v26.13.1, npm 11.20.0, scipy 1.18.1, fastapi 0.165.2, jsonschema 4.26.0, pytest 9.2.0.

## 1. Executive result

| Check | Command | Result |
| :--- | :--- | :--- |
| Full Python test suite | `.venv/bin/python -m pytest -q` | **141 passed, 0 failed, 0 skipped** (1 third-party StarletteDeprecationWarning) |
| TV2/contract unittest runner | `.venv/bin/python -m unittest discover -s tests -v` | **63 passed** locally (60 dataset + 3 backend contract; in CI TV2 job without FastAPI: 60 passed, 3 skipped) |
| Source lint | `.venv/bin/python -m ruff check src` | **All checks passed** |
| New tests lint | `ruff check tests/algorithms/test_policy_a_edge_cases.py tests/integration tests/e2e` | **All checks passed** |
| Dataset validation | `.venv/bin/python scripts/validate_dataset.py data/samples/` | **10 datasets validated, 0 validation errors** |
| Feasibility statuses | loop of `scripts/check_feasibility.py --json` over 10 fixtures | **8 FEASIBLE, 2 INFEASIBLE**, matching declared catalogue |
| Legacy prototype smoke | `.venv/bin/python scripts/validate_orders.py` | exit 0 (prints allocation log) |
| Benchmark | `.venv/bin/python -m reports.optimization.benchmark` | exit 0; updated `reports/optimization/{benchmark.md,benchmark_results.json}` |
| Frontend build | `npm --prefix src/frontend run build` | **success** (`vite build`, ~2.2s; warning chunk > 500 kB) |
| Clean-copy Python test | copy excluding caches -> `pytest -q` | **141 passed** |
| Clean online venv install | fresh `/tmp` uv venv + `uv pip install -e ".[dev,backend,optimization]"` -> `pytest -q` | **141 passed** |
| Clean npm install/build | fresh copy `npm ci --prefix src/frontend` + `npm run build` | **success** |
| Live servers (Uvicorn + Vite proxy) | curl health/datasets/compare/runs/invalid-inline | all responses matched contract |
| Live browser check | Browser MCP against `http://127.0.0.1:5174` (Uvicorn `:8012`, temp DB) | rendered `sample-small`, ran compare, displayed results and SQLite history |
| GitHub Actions CI | `gh run list` | **success** on `90bd9f6` (run `50841910227`) and `main` merge `3d25607` (run `50842174242`) |

## 2. Tests by file

| File | Count | Existing/Added | Scope |
| :--- | ---: | :--- | :--- |
| `tests/test_datasets.py` | 60 | Existing | Schema/semantic validation, generator determinism/feasibility, exhaustive oracle statuses, legacy regression |
| `tests/algorithms/test_baseline.py` | 2 | Existing | Baseline optimal example, failure is not proof |
| `tests/algorithms/test_constraints.py` | 3 | Existing | Capacity, stock, missing/unknown assignment verification |
| `tests/algorithms/test_edge_cases.py` | 6 | Existing | Missing fields, no mutation, timeout, tie-breaking |
| `tests/algorithms/test_milp.py` | 11 | Existing | All 10 fixtures + TV1 example, exhaustive check for <=5 orders |
| `tests/algorithms/test_objective.py` | 1 | Existing | shipping_cost == objective_value |
| `tests/algorithms/test_policy_a_edge_cases.py` | 31 | **Added** | Empty/one-order/zero-capacity/insufficient stock/missing route/invalid inputs, infeasibility null cost, multiple optima, baseline failure & tie-breaking, invalid algorithm/time limit, timeout with/without incumbent, solver error/invalid solution, large input, randomized oracle comparison, verifier rejections |
| `tests/test_backend_api.py` | 3 | Existing | Health/datasets, run+compare, 422 infeasible / 400 missing |
| `tests/integration/test_backend_extended.py` | 11 | **Added** | Invalid inline 400/no persist, valid inline persist, inline compare persists both, invalid compare 400, request validation matrix, 422 persistence, baseline failure 200, 404/limit validation, history filter/limit, timeout/error mapping, health metadata |
| `tests/integration/test_database.py` | 10 | **Added** | Idempotent init/seed, connection close/rollback, round-trip, duplicate allocation rollback, FK cascade/enforcement, negative cost CHECK, upsert/update, malformed upsert, list filter/limit |
| `tests/e2e/test_e2e_workflow.py` | 3 | **Added** | Full workflow on sample-medium, infeasible workflow, inline dataset workflow + history detail |
| **Total** | **141** | 86 existing + 55 added | |

## 3. Notable test outputs

```text
$ .venv/bin/python -m pytest -q
141 passed, 1 warning in 2.48s

$ .venv/bin/python scripts/validate_dataset.py data/samples/
10 datasets validated.
0 validation errors.

$ .venv/bin/python -m ruff check src
All checks passed!

$ npm --prefix src/frontend run build
✓ built in 2.15s
(!) Some chunks are larger than 500 kB after minification.
```

Feasibility oracle output over fixtures: 8 `FEASIBLE` (sample_small, sample_medium, sample_large, edge_tight_capacity, edge_tight_inventory, edge_equal_costs, edge_zero_stock, edge_unavailable_route) and 2 `INFEASIBLE` (sample_infeasible, edge_infeasible_stock).

Randomized solver verification (ad-hoc audit script, 150 random valid small datasets): MILP matched exhaustive optimum on all 150, no false infeasible, every feasible baseline solution passed `verify()` with cost ≥ optimum.

## 4. Not executed / skipped

| Item | Status | Reason |
| :--- | :--- | :--- |
| Automated browser E2E (Playwright) | Not run / not implemented at this audit stage | No Playwright dependency/browser suite at `90bd9f6`; manual Browser MCP verification performed instead. Implemented in the post-audit follow-up with 10 passing Playwright tests |
| Frontend unit/component tests | Not run / not implemented | No test runner configured for frontend |
| TypeScript typecheck | Not run / not implemented | Frontend is JSX only |
| Coverage threshold | Not enforced | No coverage gate in CI; `pytest-cov` installed but no threshold configured |
| Load/concurrency tests | Not executed | Out of current scope; SQLite local single-user design |
| GitHub Actions CI actual run | **Executed — passed** (run `50841910227` for `90bd9f6`; run `50842174242` for `main` merge `3d25607`) | Verified from `gh run list`; workflow commands were also reproduced locally |

## 5. Environment clean-run details

- **Clean Python:** copied repository without `.git`, `.venv`, `node_modules`, caches, dist, SQLite, egg-info; ran pytest with the existing venv's interpreter -> 141 passed. Then created a new venv with `uv venv` and installed editable with network (`uv pip install -e ".[dev,backend,optimization]"`); `pytest -q` -> 141 passed. (Offline uv install failed only because `pytest-cov` was not cached; online install succeeded.)
- **Clean frontend:** `npm ci --prefix src/frontend` and `npm --prefix src/frontend run build` in the clean copy -> success.
- **Live E2E:** servers started on free ports (8000 was occupied by an unrelated local service); Vite proxy override verified; browser test verified rendered UI and persisted history. Temporary DB and processes were cleaned up.

## 6. Existing issues / limitations

- Legacy originally committed `tests/` and `scripts/` still have ruff style warnings (imports/annotations/unpacked vars); new tests and all `src/` are clean. CI lints `src` and the new test files.
- No required coverage threshold.
- One third-party deprecation warning from `fastapi.testclient`/Starlette regarding `httpx` (does not affect results).
