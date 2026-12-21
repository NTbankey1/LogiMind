"""Run a deterministic large-scale generated Policy A benchmark.

Run from repository root with the project installed/editable:
    python -m reports.optimization.large_benchmark
"""

import json
from pathlib import Path
from statistics import median

from logimind.algorithms import optimize
from scripts.generate_dataset import generate_dataset
from scripts.validate_dataset import load_json_schema, validate_dataset_data

ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = ROOT / "data" / "schema" / "dataset.schema.json"
CONFIG = {
    "dataset_id": "benchmark-large-300",
    "name": "Generated Large Benchmark (300 orders)",
    "warehouses": 12,
    "orders": 300,
    "skus": 15,
    "seed": 20261221,
    "repeats": 3,
    "time_limit_seconds": 30,
}


def main() -> None:
    dataset = generate_dataset(
        num_warehouses=CONFIG["warehouses"],
        num_orders=CONFIG["orders"],
        num_skus=CONFIG["skus"],
        seed=CONFIG["seed"],
        dataset_id=CONFIG["dataset_id"],
        name=CONFIG["name"],
        description=(
            f"Generated {CONFIG['warehouses']} warehouses, {CONFIG['orders']} orders, "
            f"{CONFIG['skus']} SKUs"
        ),
    )
    schema = load_json_schema(SCHEMA_PATH)
    valid, errors = validate_dataset_data(dataset, schema)
    assert valid, errors

    rows = []
    for algorithm in ("BASELINE", "MILP"):
        runs = [
            optimize(dataset, algorithm, time_limit_seconds=CONFIG["time_limit_seconds"])
            for _ in range(CONFIG["repeats"])
        ]
        for run in runs:
            assert run["status"] != "ERROR", run
        result = runs[-1]
        summary = result["summary"]
        rows.append({
            "dataset": f"generated_{CONFIG['orders']}x{CONFIG['warehouses']}x{CONFIG['skus']}",
            "algorithm": algorithm,
            "status": result["status"],
            "termination_reason": result["termination_reason"],
            "cost": summary["shipping_cost"],
            "assigned": summary["assigned_orders"],
            "unassigned": summary["total_orders"] - summary["assigned_orders"],
            "runtime_seconds": median(
                run["summary"]["solve_time_seconds"] for run in runs
            ),
            "mip_gap": result["diagnostics"].get("mip_gap"),
        })

    out_dir = Path(__file__).parent
    payload = {"config": CONFIG, "rows": rows}
    (out_dir / "large_scale_benchmark_results.json").write_text(
        json.dumps(payload, indent=2, allow_nan=False) + "\n",
        encoding="utf-8",
    )

    lines = [
        "# Large-scale generated benchmark — Policy A",
        "",
        (
            f"Deterministic generator: {CONFIG['warehouses']} warehouses, "
            f"{CONFIG['orders']} orders, {CONFIG['skus']} SKUs, seed {CONFIG['seed']}; "
            f"{CONFIG['repeats']} runs per algorithm, median solver runtime (seconds); "
            f"SciPy/HiGHS, time limit {CONFIG['time_limit_seconds']} seconds."
        ),
        "",
        "Reproduce from repository root:",
        "",
        "```bash",
        "python -m reports.optimization.large_benchmark",
        "```",
        "",
        "| Dataset | Algorithm | Status | Reason | Cost | Assigned | Unassigned | Seconds | Gap |",
        "|---|---|---|---|---:|---:|---:|---:|---:|",
    ]
    for row in rows:
        lines.append(
            "| "
            + " | ".join(
                str(row[key])
                for key in (
                    "dataset",
                    "algorithm",
                    "status",
                    "termination_reason",
                    "cost",
                    "assigned",
                    "unassigned",
                    "runtime_seconds",
                    "mip_gap",
                )
            )
            + " |"
        )
    lines += [
        "",
        (
            "The generated instance validates against the canonical schema and is "
            "feasible by construction. Baseline greedy can fail without proving "
            "infeasibility (`NO_SOLUTION_FOUND`), while MILP returns an optimal "
            "complete Policy A allocation within the configured time limit."
        ),
        "",
    ]
    (out_dir / "large_scale_benchmark.md").write_text(
        "\n".join(lines),
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
