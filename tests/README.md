# Test Suite: `tests/`

Automated tests for the Policy A dataset contract, optimization engine, backend
API, SQLite persistence, and end-to-end workflow. TV2 contract tests use
`unittest`; the full suite is collected by `pytest` (182 tests as of
2026-12-22, coverage gate 75%), plus 13 Vitest frontend component/unit tests
(`src/frontend/src/**/*.test.ts[x]`, coverage gates 80/75/70/80) and 11
Playwright browser E2E tests under `src/frontend/e2e/`.

## Current suite

| File | Tests | Scope |
| :--- | ---: | :--- |
| [`test_datasets.py`](test_datasets.py) | 60 | Schema/semantic validation, generator determinism and feasibility, exhaustive feasibility statuses, repository regressions. |
| [`test_backend_api.py`](test_backend_api.py) | 3 | Original backend contract tests (`unittest`; skipped when FastAPI is absent). |
| [`algorithms/`](algorithms/) | 54 | Baseline, MILP, constraints, objective, edge cases, timeout/status mapping, randomized exhaustive oracle comparison. |
| [`integration/test_backend_extended.py`](integration/test_backend_extended.py) | 11 | Inline/stored datasets, validation errors, history endpoints, status/error mapping. |
| [`integration/test_database.py`](integration/test_database.py) | 10 | SQLite transactions, foreign keys, unique constraint, connection closing, round-trip persistence. |
| [`integration/test_health_checks.py`](integration/test_health_checks.py) | 4 | Liveness vs readiness, real read-only SQLite checks, missing/corrupt/uninitialized DB failures. |
| [`integration/test_resource_limits.py`](integration/test_resource_limits.py) | 7 | Config fallback/clamping, solver time-limit bounds, request body 413 boundary, dataset dimension limits (inline and stored). |
| [`e2e/test_e2e_workflow.py`](e2e/test_e2e_workflow.py) | 3 | Full dataset → validate → optimize → verify → API → SQLite → history workflow. |
| [`real_world/test_real_world_pipeline.py`](real_world/test_real_world_pipeline.py) | 12 | UCI pipeline manifest/hash, cleaning, provenance, scenarios, solver invariants, experiment artifacts, minimal XLSX run. |
| [`real_world/test_olist_pipeline.py`](real_world/test_olist_pipeline.py) | 6 | Olist provenance/validation, freight scenario, solver/oracle invariants, artifacts, CSV pipeline and hash checks. |
| [`real_world/test_real_world_api.py`](real_world/test_real_world_api.py) | 8 | Real-world API import/persist/run/history, default seeding of 18 datasets, provenance/constraint preview, What-If simulation and benchmark suite. |
| [`real_world/test_data_usage_policy.py`](real_world/test_data_usage_policy.py) | 4 | Provenance/license flags, no PII or raw files in canonical directories, attribution and gitignore policy. |
| [`../src/frontend/src/api.test.ts`](../src/frontend/src/api.test.ts) | 3 | Typed API client envelopes, URL/payload handling and structured errors. |
| [`../src/frontend/src/utils/format.test.ts`](../src/frontend/src/utils/format.test.ts) | 7 | Currency/number/time/utilization formatting, provenance labels and CSV export. |
| [`../src/frontend/src/App.test.tsx`](../src/frontend/src/App.test.tsx) | 3 | Dashboard/provenance, real-world dataset selection/compare, history/report navigation, initial load failure retry. |

## Prerequisites

- Python 3.10 or newer.
- `jsonschema` (required by `scripts/validate_dataset.py`).
- `pytest` + `pytest-cov` for Python tests/coverage; Node.js 20+ and `npm ci --prefix src/frontend` for frontend tests/build/E2E.

```bash
pip install jsonschema pytest
# or
pip install -e ".[dev]"
```

## Running the tests

From the repository root:

```bash
# Standard library runner (used by CI)
python -m unittest discover -s tests -v

# pytest with coverage gate (used by CI)
python -m pytest -q --cov=logimind --cov=scripts --cov-fail-under=75

# Frontend typecheck, component tests with coverage, build
npm --prefix src/frontend run typecheck
npm --prefix src/frontend run test:coverage
npm --prefix src/frontend run build

# Playwright browser E2E (starts backend + Vite with a temporary SQLite DB)
npm --prefix src/frontend run test:e2e
```

Running `python -m unittest` from other directories may break the `scripts`
imports; run from the repository root.

## What the suite covers

| Class | Coverage |
| :--- | :--- |
| `TestDatasetSchemaAndValidation` | Small/medium/large fixtures pass; missing required fields; unknown fields at root and nested; duplicate IDs; duplicate JSON object keys; unknown SKU/warehouse references; incomplete inventory; negative stock/capacity/cost; `NaN`/`Infinity`; boolean rejection; zero cost and zero stock; omitted routes; unsupported schema version; Policy B rejection; all committed fixtures structurally valid. |
| `TestDatasetGenerator` | Determinism across calls and CLI runs (byte-identical); different seeds differ; generated dataset validates; generated dataset is feasible; invalid arguments rejected; written file is valid JSON; feasibility across several seeds. |
| `TestFeasibilityChecker` | Every committed fixture matches its declared status; tight-capacity, tight-inventory, equal-cost, zero-stock, and unavailable-route fixtures are feasible; capacity- and stock-infeasible fixtures are infeasible; state limit returns `UNKNOWN` (not `INFEASIBLE`); invalid and missing input return `INVALID`; input is not mutated; returned assignments satisfy capacity, stock, route, and cost invariants. |
| `TestRepositoryRegression` | Legacy `data/legacy/benchmark_data.json` and `scripts/validate_orders.py` remain present and untouched. |

Expected fixture statuses are asserted in
`TestFeasibilityChecker.test_all_fixtures_match_declared_feasibility_status`, so a
new fixture must be added to that table and to the catalogue in
[`data/README.md`](../data/README.md).

## Layout

```text
tests/
├── algorithms/     # TV3 solver unit tests
├── integration/    # API + database integration tests
├── e2e/            # End-to-end API → solver → SQLite workflow
├── real_world/     # UCI/Olist pipelines, real-world API and data-usage policy tests
├── test_datasets.py
└── test_backend_api.py
```

The methodology, invariants, and required edge cases are in
[`docs/testing-strategy.md`](../docs/testing-strategy.md) and
[`docs/project-management/test-plan.md`](../docs/project-management/test-plan.md).

## Interpreting results

- `OK` with exit code `0`: all tests passed.
- `FAILED`/`ERROR` with a non-zero exit code: a contract, generator, or
  feasibility invariant regressed. The assertion message names the fixture or
  field involved.
- A feasibility test expecting `INFEASIBLE` must never accept `UNKNOWN`. A
  search-limit result is reported separately and is not proof of infeasibility.
- Tests do not require network access. Solver tests need `scipy`; backend/database
  tests need `fastapi`, `httpx` and use temporary SQLite files; browser E2E tests
  need Node.js, Playwright Chromium and backend dependencies, and use a fresh
  temporary SQLite database per run. CI's TV2 job has only `jsonschema`, so it
  runs `unittest discover` on top-level TV2/contract tests; the full `pytest`
  job installs all extras, lints `src scripts tests`, and runs all 182 tests with
  the 75% coverage gate; the `frontend-build` job runs 13 Vitest tests with
  coverage gates, `tsc --noEmit`, and `vite build`; the `frontend-e2e` job runs
  the 11 Playwright tests.

## Rules

- A test may only assert behavior that an actual implementation provides.
- Use curated fixtures from `data/samples/`; the legacy prototype fixture stays
  in `data/legacy/` and is not part of the Policy A contract.
- For optimization tests, assert validity invariants (one warehouse per order,
  per-SKU stock, order-count capacity, total cost recomputation) and objective
  values rather than one arbitrary optimal assignment.
- Distinguish a mathematically infeasible instance from invalid input.
- Keep tests deterministic: fixed seeds and a documented tie-breaking rule.
- Do not commit generated test output, caches, or databases.

## Current verification and CI

The TV2 job in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) installs
`jsonschema`, validates the ten canonical fixtures, runs the TV2/contract suite,
asserts the expected feasibility status of every fixture, and verifies generator
determinism. The `python-tests` job installs all extras, runs
`ruff check src scripts tests`, and runs the full pytest suite with the 75%
coverage gate. The repository-hygiene job parses JSON fixtures, checks Markdown
links, checks essential files, and smoke-runs the legacy prototype. The
`frontend-build` job runs `npm run test:coverage` (13 Vitest tests, coverage
gates 80/75/70/80) and `npm run build` (`tsc --noEmit && vite build`). The
`frontend-e2e` job starts the real backend and Vite dev server with a temporary
SQLite database and runs `npm run test:e2e` (11 Playwright tests).
