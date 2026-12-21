# Optimization Engine Audit — LogiMind

> Audit date: 2026-12-21
> Scope: `src/logimind/algorithms/` (baseline, MILP, adapter, result verification), `reports/optimization/`, `tests/algorithms/`.

## 1. Baseline audit

Implementation: `src/logimind/algorithms/baseline/{allocator,greedy}.py`, `result.py`.

| Check | Result |
| :--- | :--- |
| Eligibility | `allocator.eligible(order, warehouse)` requires route in `shipping_costs`, `capacity_orders > 0`, and initial inventory covering every SKU in the order. |
| Candidate generation | `candidates(dataset)` iterates sorted orders and sorted warehouses; MILP builds variables only on eligible pairs `E`. |
| Ordering | Orders sorted by `order_id` string ascending (`O10` before `O2`); deterministic. |
| Warehouse choice | Minimum `(shipping_costs[j], warehouse_id)`; deterministic tie-breaking. |
| Capacity/stock updates | Copies `capacity_orders` and `inventory`; decrements after assignment; never mutates input dataset. |
| Cost calculation | Sum of whole-order shipping costs via `fsum` in `result.verify`; equals `objective_value`. |
| Failure handling | Returns `status = NO_SOLUTION_FOUND`, `termination_reason = BASELINE_FAILED`, `shipping_cost = null`, `allocations = []`, diagnostics with `failed_order_id` and `temporary_assignments`; never returns `INFEASIBLE`. |
| Determinism | No randomness; same input produces identical allocations. |
| Complexity | O(|I| · |J| · |K|) eligibility checks; negligible for benchmark sizes. |
| Risk checks | Double allocation impossible (one assignment per order); capacity/inventory guarded before assignment and re-verified by `result.verify()`; invalid warehouses excluded by route check. |

Baseline is a greedy heuristic, not an optimality claim: status is `FEASIBLE` with `termination_reason = HEURISTIC_COMPLETE`.

## 2. MILP audit

Implementation: `src/logimind/algorithms/milp/{model,constraints,objective,solver}.py`.

| Check | Result |
| :--- | :--- |
| Decision variables | Binary `x_ij` on eligible pairs `E` (`integrality = ones(n)`, `bounds = Bounds(0, 1)`). |
| Objective | `c_ij` from `orders[].shipping_costs[warehouse_id]`, float array; minimize total shipping cost only. |
| Order constraint | `sum_j x_ij = 1` for every order (lower = upper = 1). |
| Capacity constraint | `sum_i x_ij <= capacity_orders_j` for every warehouse. |
| Stock constraints | For every warehouse and every SKU: `sum_i q_ik x_ij <= s_jk`; uses only items present in the order (`get(sku, 0)`). |
| Variable bounds/integrality | 0/1 bounds and binary integrality; post-solve check rejects non-finite, fractional (>1e-6), or out-of-range values. |
| Input validation | Delegated to canonical TV2 validator (`scripts/validate_dataset.py`) before model build; invalid dataset -> `ERROR`/`VALIDATION_ERROR`. |
| Solver configuration | `scipy.optimize.milp`, options `time_limit` (validated positive finite) and `mip_rel_gap = 0.0`. |
| No eligible pair | If any order has no eligible pair, returns `INFEASIBLE` with reason `NO_ELIGIBLE_WAREHOUSE` (proof: that order cannot be served by any warehouse). |
| Infeasibility | HiGHS status 2 -> `INFEASIBLE`, `INFEASIBILITY_PROVEN`. |
| Time limit | HiGHS status 1: with integral incumbent -> `FEASIBLE`/`TIME_LIMIT`; without incumbent -> `NO_SOLUTION_FOUND`/`TIME_LIMIT`. |
| Other solver statuses | Status not in {0,1,2} (e.g. unbounded/other) -> `ERROR`/`SOLVER_ERROR`. |
| Result extraction | `x > 0.5`; duplicate order assignment -> `ERROR`/`INVALID_SOLUTION`; every successful result re-checked by `result.verify()`. |
| Numerical stability | Constraint matrix sparse CSR built from exact integer quantities and double costs; benchmark costs are moderate; `mip_gap`/`best_bound` exposed in diagnostics when finite. |
| Result extraction fields | `summary.total_orders`, `assigned_orders`, `shipping_cost`, `objective_value`, `solve_time_seconds`; `diagnostics` has `remaining_stock`, `solver_message`, `mip_gap`, `best_bound`. |

No solver/objective/constraint bug was found in the optimization engine. One doc-level inconsistency was fixed: baseline failure is `NO_SOLUTION_FOUND`/`BASELINE_FAILED`, not a separate status (documented in `requirements.md`, `mathematical-model.md`, `api-contract.md`).

## 3. Baseline vs MILP verification

Method: (a) all 10 canonical fixtures via `reports/optimization/benchmark.py` (3 runs each, 30s limit); (b) randomized small-instance comparison against an exhaustive oracle (150 random valid instances: 1–3 warehouses, 1–5 orders, 1–3 SKUs) during this audit; (c) deterministic regression test `test_milp_matches_exhaustive_optimum_on_random_small_instances`.

Benchmark summary (re-run 2026-12-21, `reports/optimization/benchmark.md`):

| Dataset | Baseline | MILP | Notes |
| :--- | :--- | :--- | :--- |
| `sample_small` (2/3/2) | FEASIBLE, 12.0 | OPTIMAL, 12.0 | equal |
| `sample_medium` (4/20/5) | FEASIBLE, 192.82 | OPTIMAL, 172.14 | MILP saves 20.68 (10.725%) |
| `sample_large` (8/60/10) | NO_SOLUTION_FOUND (BASELINE_FAILED) | OPTIMAL, 406.02 | baseline incomplete; comparison % null |
| `sample_infeasible`, `edge_infeasible_stock` | NO_SOLUTION_FOUND | INFEASIBLE | infeasible valid datasets |
| 6 edge feasible fixtures | FEASIBLE | OPTIMAL | costs equal; all verified |

Randomized oracle: **150/150 instances matched** exhaustive optimum (no MISMATCH / FALSE INFEASIBLE / OTHER), and every feasible baseline result passed `result.verify()` with cost ≥ MILP optimum. This is reproducible from the audit script pattern in `tests/algorithms/test_policy_a_edge_cases.py`.

## 4. Edge case coverage

| Required edge case | Test / evidence | Outcome |
| :--- | :--- | :--- |
| Empty dataset | `test_empty_dataset_is_validation_error_not_crash` | `ERROR`/`VALIDATION_ERROR` (canonical schema requires >= 1 item) |
| One order / one warehouse | `test_single_order_single_warehouse_optimal` | `OPTIMAL`, cost 4.0 |
| Zero capacity | `test_zero_capacity_is_infeasible` | `INFEASIBLE`/`NO_ELIGIBLE_WAREHOUSE` |
| Insufficient inventory | `test_insufficient_inventory_is_infeasible` | `INFEASIBLE` |
| Missing shipping route | `test_missing_route_is_infeasible`, `edge_unavailable_route` fixture | route never used / infeasible if no route |
| Invalid SKU | mutation in `test_invalid_inputs_return_validation_error` | `ERROR`/`VALIDATION_ERROR` |
| Duplicate IDs (SKU/warehouse/order) | same mutation test + `tests/test_datasets.py` | `ERROR`/`VALIDATION_ERROR` |
| Negative quantities / costs / stock / capacity | same mutation test | `ERROR`/`VALIDATION_ERROR` |
| Non-finite costs (NaN/Inf) | mutation test + dataset tests | `ERROR`/`VALIDATION_ERROR` |
| Very large input | `test_large_feasible_input_still_solves_optimally` (15 orders/4 warehouses) + `sample_large` 60 orders benchmark | `OPTIMAL` |
| Infeasible input | `test_infeasible_dataset_has_null_cost_and_no_partial_allocation`, fixtures | `INFEASIBLE`, null cost, no allocations |
| Multiple optimal solutions | `test_multiple_optimal_solutions_are_accepted`, `edge_equal_costs` | both valid optima accepted, cost 20/12 |
| Solver timeout without solution | `test_timeout_without_solution_is_no_solution_found` | `NO_SOLUTION_FOUND`/`TIME_LIMIT` |
| Solver timeout with incumbent | `test_timeout_with_incumbent_is_feasible` | `FEASIBLE`/`TIME_LIMIT` |
| Solver unbounded/error | `test_solver_error_statuses_are_mapped_to_error` | `ERROR`/`SOLVER_ERROR` |
| Invalid/fractional/missing solver solution | `test_fractional_or_missing_solver_solution_is_invalid` | `ERROR`/`INVALID_SOLUTION` |
| Input mutation | `tests/algorithms/test_edge_cases.py::test_no_mutation` | unchanged |
| Independent verifier rejects violations | `test_verify_rejects_extra_missing_and_constraint_violations` | raises `ValueError` |

## 5. Residual limitations / risks

1. **Validator loading path (P3):** `optimizer.py` loads `scripts/validate_dataset.py` from the repository checkout (cached). Works for repo/editable install; a standalone non-editable wheel would need the validator packaged inside `logimind`.
2. **Scale:** benchmark covers up to 60 orders / 8 warehouses; larger instances may need solver tuning or time limit increases. No time-limit stress benchmark beyond fixtures.
3. **Determinism of optimal assignment with multiple optima:** MILP may return any optimal assignment (documented and tested); cost is deterministic.
4. **Tolerance:** integrality tolerance 1e-6 and final discrete re-verification; costs compared with floating point (tests use `approx`/`places=6`).
