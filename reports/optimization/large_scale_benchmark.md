# Large-scale generated benchmark — Policy A

Deterministic generator: 12 warehouses, 300 orders, 15 SKUs, seed 20261221; 3 runs per algorithm, median solver runtime (seconds); SciPy/HiGHS, time limit 30 seconds.

Reproduce from repository root:

```bash
python -m reports.optimization.large_benchmark
```

| Dataset | Algorithm | Status | Reason | Cost | Assigned | Unassigned | Seconds | Gap |
|---|---|---|---|---:|---:|---:|---:|---:|
| generated_300x12x15 | BASELINE | NO_SOLUTION_FOUND | BASELINE_FAILED | None | 0 | 300 | 0.0048366779992647935 | None |
| generated_300x12x15 | MILP | OPTIMAL | OPTIMALITY_PROVEN | 1686.92 | 300 | 0 | 4.129095719999896 | 0.0 |

The generated instance validates against the canonical schema and is feasible by construction. Baseline greedy can fail without proving infeasibility (`NO_SOLUTION_FOUND`), while MILP returns an optimal complete Policy A allocation within the configured time limit.
