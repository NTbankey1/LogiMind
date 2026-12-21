# Documentation Audit — LogiMind

> Audit date: 2026-12-21
> Scope: README, CLAUDE.md, docs/*, ADRs, API contract, architecture, requirements, mathematical model, data dictionary, project-management docs, module READMEs, historical audit docs.

## 1. Contradictions found and resolved

| ID | Document(s) | Contradiction before | Authoritative implementation evidence | Resolution |
| :--- | :--- | :--- | :--- | :--- |
| DOC-001 | `docs/decisions/0001-...md`, `decisions/README.md` | ADR-001 `PROPOSED` recommending PuLP/CBC while `milp/solver.py` uses `scipy.optimize.milp`/HiGHS | `src/logimind/algorithms/milp/solver.py`, `benchmark.md` | ADR-001 marked `SUPERSEDED` with historical note; new ADR-005 documents SciPy/HiGHS decision with code/test/benchmark evidence; ADR index updated. |
| DOC-002 | `docs/decisions/0002-...md`, `0003-...md`, `decisions/README.md` | ADR-002/003 still `PROPOSED`; ADR-003 proposed SQLAlchemy/SQLModel; stated DB file `data/logimind.db` | FastAPI backend in `src/logimind/backend/`; `db.py` uses stdlib `sqlite3` directly; default `data/logimind_backend.sqlite3` | ADR-002/003 set `ACCEPTED` with revision notes explaining manual validation via canonical validator and direct `sqlite3` schema/constraints; index updated. |
| DOC-003 | `docs/api-contract.md` | Health example said `solver_backend: "PuLP / CBC"`; compare examples used `termination_reason: "COMPLETED"`; response lacked `diagnostics`; no runs history endpoints; error table lacked 404; status/reason vocabulary incomplete | `api.py`, `services.py`, `db.py`, tests | Contract updated: actual health value, 5 statuses + full termination reason table, diagnostics documented, `NOT_FOUND` 404, history endpoints §4.6/§4.7, persistence notes, updated examples. |
| DOC-004 | `docs/architecture.md` | Claimed no package/frontend exists; diagram showed PuLP/OR-Tools, `/benchmarks`, `/allocations`, Pydantic validation, SQLite ORM-like "repo" | Actual repository layout and endpoints | Rewritten to actual architecture: FastAPI routes, `services.py`, `db.py` sqlite3, SciPy/HiGHS, `src/frontend/`, actual endpoints/statuses, implemented test count 141 and limitations. |
| DOC-005 | `docs/project-management/project-status.md` | Said backend/solver/frontend/test integration not implemented, 86 tests, ADR-001..003 `PROPOSED`, blockers B-02..B-05 open | Current code/tests/CI | Rewritten with verified 2026-12-21 facts (141 tests, ADR statuses, implemented modules, resolved blockers, remaining limitations). |
| DOC-006 | `README.md` | Sections 3.1–3.4 and feature table said solver/backend/frontend/chosen tests not implemented; "86 tests"; CI only 2 jobs; ADR-001 pending; no history | Current repo | Updated features, counts (141 tests), CI 4 jobs, architecture/test/roadmap sections, configurable proxy, history endpoints, audit reports link. |
| DOC-007 | `docs/requirements.md` | Proposed field names (`capacity`, `stock`, `quantity`) vs canonical `capacity_orders`/`inventory`/`items`/`shipping_costs`; mentioned `money_unit` absent from schema; "2–3 warehouses" vs 4/8 fixtures; `BASELINE_FAILED` listed as status vs API `NO_SOLUTION_FOUND` + reason; empty-dataset rule vs schema `minItems: 1` | `data/schema/dataset.schema.json`, `docs/data-dictionary.md`, `api-contract.md`, `greedy.py` | Updated canonical field table, documented money-unit absence, warehouse scale (>=1; typical 2–3; fixtures 4/8), unified baseline failure vocabulary, clarified empty dataset validation error. |
| DOC-008 | `docs/data-dictionary.md` | Said Policy B retained in `mathematical-model.md` §3 and `requirements.md` (no longer true); no note on `money_unit` | Current docs/schema | Corrected Policy B reference to ADR-004 context/overview; added note that schema v1.0 has no separate `money_unit` field. |
| DOC-009 | `CLAUDE.md`, `src/README.md`, `tests/README.md`, `src/frontend/README.md`, `src/logimind/algorithms/milp/README.md` | Frontend path `frontend/` vs actual `src/frontend/`; "no automated test suite exists yet"; frontend README described mock prototype/no backend; tests README listed only TV2; MILP README said ADR-001 PuLP proposed | Actual repo | Updated paths, current test suite (141), actual frontend behavior/commands/proxy override/limitations, test file table/layout, ADR-005 reference. |
| DOC-010 | `docs/testing-strategy.md`, `docs/integration-guide.md`, `docs/project-management/integration-plan.md`, `task-tracker.md`, `test-plan.md`, `team-responsibilities.md`, `repository-cleanup-plan.md` | "Tests/backend/frontend not implemented", "Blocked"/"Not Started" statuses, old paths/commands | Current code/tests | Testing strategy §6 updated to actual commands/results; integration checklists/statuses/readiness updated; task-tracker rewritten to current verified statuses; test-plan statuses updated to Pass; cleanup plan marked historical; team responsibilities updated solver/frontend paths. |
| DOC-011 | `docs/audit/*` | 2026-12-07 reports could be mistaken for current state (86 tests, old integration claims) | Current audit | Added historical/superseded headers linking to `reports/audit/` current deliverables; kept history. |
| DOC-012 | `docs/mathematical-model.md` | Baseline pseudocode returned status `BASELINE_FAILED`; inconsistent with API/implementation | `greedy.py`, `api-contract.md` | Pseudocode/§8.3 updated to `NO_SOLUTION_FOUND` with `termination_reason = BASELINE_FAILED`. |

## 2. Documentation consistency after changes

- Every internal relative Markdown link is checked by CI's link script (updated to skip vendor/cache dirs); checked locally after writing reports (see TESTING_REPORT).
- ADR history preserved: ADR-001 remains readable but marked `SUPERSEDED`; ADR-002/003/004/005 are `ACCEPTED`.
- Single authoritative docs retained: requirements, mathematical model, API contract, data dictionary, testing strategy, architecture, project overview; other docs link rather than duplicate business rules.
- No fabricated member names, GitHub handles, deadlines, or PR statuses were introduced; `TBD` preserved where unknown.

## 3. Remaining documentation limitations

- `docs/audit/ui-demo/` screenshots/video were re-captured on 2026-12-22 for the current integrated UI (22 screenshots, `demo.mp4`, `ui-check-report.json`; tái lập bằng `npm --prefix src/frontend run demo:capture`).
- `docs/reference/project-analysis.docx` is a binary academic source document and was not parsed/audited.
- Planning docs (`integration-plan.md`, `test-plan.md`, `repository-cleanup-plan.md`) retain some historical narrative with dated update notes rather than full rewrites; current status is authoritative in `project-status.md` and `reports/audit/`.
- Original TV2 tests/scripts still contain legacy ruff style warnings (not documentation, but developer-experience note).
