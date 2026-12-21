# ADR-005: Use SciPy `milp` with HiGHS for the Policy A MILP solver

## Status
ACCEPTED (2026-12-21) — supersedes ADR-001.

## Context
ADR-001 proposed PuLP/CBC for the MILP solver but remained `PROPOSED`. The merged implementation in `src/logimind/algorithms/milp/` uses `scipy.optimize.milp`, which ships the open-source HiGHS backend. The model is small and sparse enough to be expressed directly as a constraint matrix, and SciPy is already the scientific Python dependency available in the project environment.

## Decision
Use `scipy.optimize.milp` (HiGHS) as the MILP solver for Policy A. The binary decision variables are created only for eligible order–warehouse pairs `E` (`src/logimind/algorithms/milp/model.py`), constraints are built in `constraints.py`, the objective in `objective.py`, and solver status/result mapping in `solver.py`. The time limit is passed as `options.time_limit` with `mip_rel_gap = 0.0`.

## Evidence
- Code: `src/logimind/algorithms/milp/{model,constraints,objective,solver}.py`, `src/logimind/algorithms/optimizer.py`.
- Tests: `tests/algorithms/test_milp.py`, `tests/algorithms/test_policy_a_edge_cases.py` (timeout, infeasibility, invalid solution, randomized comparison against exhaustive search), `tests/e2e/test_e2e_workflow.py`.
- Benchmark: `reports/optimization/benchmark.md` and `benchmark_results.json` (10 fixtures, 3 runs each, HiGHS gap reported).

## Consequences
- **Positive:** No additional solver dependency beyond `scipy`; reproducible native HiGHS MIP gap, dual bound and status; easy matrix construction for the binary assignment formulation.
- **Negative / Risks:** SciPy's MILP API exposes fewer modeling conveniences than PuLP/OR-Tools; very large instances may need solver tuning or a dedicated modeling layer. HiGHS raises status 1 on time limit, which the adapter maps to `FEASIBLE` only with an integral incumbent and otherwise `NO_SOLUTION_FOUND` — never `INFEASIBLE`.
