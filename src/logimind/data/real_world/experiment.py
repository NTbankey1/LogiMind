"""Reproducible Baseline vs MILP experiments on real-world-derived scenarios.

Usage from repository root:
    python -m logimind.data.real_world.experiment \
        --data-dir data/real_world \
        --reports-dir reports/real-world-data
"""

from __future__ import annotations

import argparse
import copy
import json
import statistics
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from logimind.algorithms import optimize
from logimind.algorithms.result import verify

from .scenarios import build_derived_dataset

ROOT = Path(__file__).resolve().parents[4]
SCENARIO_ORDER = [
    "real_online_retail_observed",
    "real_online_retail_derived",
    "real_online_retail_simulated",
    "real_online_retail_infeasible",
]
SCENARIO_LABELS = {
    "real_online_retail_observed": "A. Observed order subset (single-origin structural completion)",
    "real_online_retail_derived": "B. Derived-data scenario (deterministic virtual warehouses/costs)",
    "real_online_retail_simulated": "C. Operational simulation (seeded missing logistics fields)",
    "real_online_retail_infeasible": "D. Controlled infeasible scenario",
}


def _is_complete(run: dict[str, Any]) -> bool:
    summary = run["summary"]
    return (
        run["status"] in ("OPTIMAL", "FEASIBLE")
        and summary.get("assigned_orders") == summary.get("total_orders")
        and summary.get("shipping_cost") is not None
    )


def _evaluate_run(dataset: dict[str, Any], algorithm: str, repeats: int, time_limit: float) -> dict[str, Any]:
    runs = []
    for _ in range(repeats):
        result = optimize(dataset, algorithm, time_limit_seconds=time_limit)
        if result["status"] == "ERROR":
            raise RuntimeError(f"Solver error on {dataset['dataset_id']} {algorithm}: {result}")
        runs.append(result)
    last = runs[-1]
    summary = last["summary"]
    complete = _is_complete(last)
    verification = "not_applicable"
    if complete:
        assignments = {item["order_id"]: item["warehouse_id"] for item in last["allocations"]}
        allocations, verified_cost, _, _ = verify(dataset, assignments)
        if abs(verified_cost - float(summary["shipping_cost"])) > 1e-6:
            raise AssertionError("Independent verification cost mismatch")
        verification = f"PASSED ({len(allocations)} orders, cost {verified_cost:.2f})"

    capacity_util_mean = None
    capacity_util_max = None
    inventory_util_pct = None
    allocated_units = None
    if complete:
        utilized = [
            row["utilization_pct"]
            for row in last.get("warehouse_utilization", [])
            if row.get("utilization_pct") is not None
        ]
        if utilized:
            capacity_util_mean = round(statistics.mean(utilized), 2)
            capacity_util_max = round(max(utilized), 2)
        orders = {order["order_id"]: order for order in dataset["orders"]}
        allocated_units = sum(
            sum(orders[allocation["order_id"]]["items"].values())
            for allocation in last["allocations"]
        )
        available_units = sum(
            sum(warehouse["inventory"].values())
            for warehouse in dataset["warehouses"]
        )
        inventory_util_pct = (
            round(100.0 * allocated_units / available_units, 2)
            if available_units > 0
            else None
        )

    runtimes = [item["summary"]["solve_time_seconds"] for item in runs]
    return {
        "algorithm": algorithm,
        "status": last["status"],
        "termination_reason": last["termination_reason"],
        "complete_feasible": complete,
        "cost": summary.get("shipping_cost"),
        "assigned_orders": summary.get("assigned_orders"),
        "total_orders": summary.get("total_orders"),
        "unassigned_orders": (
            summary.get("total_orders", 0) - summary.get("assigned_orders", 0)
            if summary.get("total_orders") is not None
            else None
        ),
        "runtime_median_seconds": round(statistics.median(runtimes), 6),
        "runtime_min_seconds": round(min(runtimes), 6),
        "runtime_max_seconds": round(max(runtimes), 6),
        "mip_gap": last.get("diagnostics", {}).get("mip_gap"),
        "capacity_utilization_mean_pct": capacity_util_mean,
        "capacity_utilization_max_pct": capacity_util_max,
        "inventory_utilization_pct": inventory_util_pct,
        "allocated_units": allocated_units,
        "independent_verification": verification,
        "repeats": repeats,
    }


def _comparison(dataset_id: str, baseline: dict[str, Any], milp: dict[str, Any]) -> dict[str, Any]:
    if baseline["complete_feasible"] and milp["complete_feasible"]:
        base_cost = float(baseline["cost"])
        milp_cost = float(milp["cost"])
        absolute = round(base_cost - milp_cost, 6)
        relative = round(100.0 * (base_cost - milp_cost) / base_cost, 4) if base_cost > 0 else None
        note = (
            "Computed because both algorithms produced complete feasible allocations"
            if relative is not None
            else "Both complete; relative savings undefined because Baseline cost is 0"
        )
        return {
            "dataset_id": dataset_id,
            "comparable": True,
            "baseline_cost": base_cost,
            "milp_cost": milp_cost,
            "cost_savings_absolute": absolute,
            "cost_savings_pct": relative,
            "note": note,
        }
    return {
        "dataset_id": dataset_id,
        "comparable": False,
        "baseline_cost": baseline["cost"],
        "milp_cost": milp["cost"],
        "cost_savings_absolute": None,
        "cost_savings_pct": None,
        "note": (
            "Not calculated: at least one algorithm did not produce a complete feasible "
            f"allocation (Baseline={baseline['status']}, MILP={milp['status']})."
        ),
    }


def _run_pair(dataset: dict[str, Any], repeats: int, time_limit: float) -> tuple[dict[str, Any], dict[str, Any]]:
    baseline = _evaluate_run(dataset, "BASELINE", repeats, time_limit)
    milp = _evaluate_run(dataset, "MILP", repeats, time_limit)
    return baseline, milp


def _load_observed_subset(reports_dir: Path) -> tuple[list[dict[str, Any]], dict[str, str], dict[str, Any]]:
    payload = json.loads((reports_dir / "observed_orders_subset.json").read_text(encoding="utf-8"))
    return payload["orders"], payload["sku_catalogue"], payload


def _sensitivity_experiments(
    data_dir: Path,
    reports_dir: Path,
    repeats: int,
    time_limit: float,
) -> dict[str, Any]:
    orders, sku_catalogue, subset_payload = _load_observed_subset(reports_dir)
    subset_rule = subset_payload["subset_rule"]
    experiments: dict[str, Any] = {}

    size_rows = []
    for count in (20, 50, 75, len(orders)):
        variant = build_derived_dataset(
            orders[:count],
            sku_catalogue,
            subset_rule,
            dataset_id=f"sensitivity_derived_size_{count}",
        )
        baseline, milp = _run_pair(variant, repeats, time_limit)
        size_rows.append({
            "orders": count,
            "skus": len(variant["skus"]),
            "baseline": baseline,
            "milp": milp,
            "comparison": _comparison(variant["dataset_id"], baseline, milp),
        })
    experiments["dataset_size"] = size_rows

    buffer_rows = []
    for buffer_pct in (0.0, 0.10, 0.25, 0.50, 1.00):
        variant = build_derived_dataset(
            orders,
            sku_catalogue,
            subset_rule,
            dataset_id=f"sensitivity_derived_buffer_{buffer_pct:.2f}",
            inventory_buffer_pct=buffer_pct,
            capacity_buffer_pct=buffer_pct,
        )
        baseline, milp = _run_pair(variant, repeats, time_limit)
        buffer_rows.append({
            "buffer_pct": buffer_pct,
            "baseline": baseline,
            "milp": milp,
            "comparison": _comparison(variant["dataset_id"], baseline, milp),
        })
    experiments["resource_buffer"] = buffer_rows

    cost_rows = []
    for rate in (0.02, 0.05, 0.10):
        variant = build_derived_dataset(
            orders,
            sku_catalogue,
            subset_rule,
            dataset_id=f"sensitivity_derived_cost_rate_{rate:.2f}",
            cost_rate=rate,
        )
        baseline, milp = _run_pair(variant, repeats, time_limit)
        cost_rows.append({
            "cost_rate": rate,
            "baseline": baseline,
            "milp": milp,
            "comparison": _comparison(variant["dataset_id"], baseline, milp),
        })
    experiments["shipping_cost_assumption"] = cost_rows

    demand = Counter()
    for order in orders:
        for sku_id, quantity in order["items"].items():
            demand[sku_id] += quantity
    ranked_skus = [sku_id for sku_id, _ in sorted(demand.items(), key=lambda item: (-item[1], item[0]))]
    sku_rows = []
    for top_k in (5, 10, 25, 50, len(ranked_skus)):
        allowed = set(ranked_skus[:top_k])
        selected_orders = [
            order for order in orders
            if set(order["items"]).issubset(allowed)
        ]
        selected_skus = sorted({
            sku_id
            for order in selected_orders
            for sku_id in order["items"]
        })
        variant = build_derived_dataset(
            selected_orders,
            {sku_id: sku_catalogue[sku_id] for sku_id in selected_skus},
            subset_rule,
            dataset_id=f"sensitivity_derived_topk_{top_k}",
        )
        baseline, milp = _run_pair(variant, repeats, time_limit)
        sku_rows.append({
            "top_k_skus": top_k,
            "orders": len(selected_orders),
            "skus_in_dataset": len(selected_skus),
            "baseline": baseline,
            "milp": milp,
            "comparison": _comparison(variant["dataset_id"], baseline, milp),
        })
    experiments["sku_diversity_topk"] = sku_rows

    base_derived = json.loads(
        (data_dir / "real_online_retail_derived.json").read_text(encoding="utf-8")
    )
    total_demand: dict[str, int] = {sku["sku_id"]: 0 for sku in base_derived["skus"]}
    for order in base_derived["orders"]:
        for sku_id, quantity in order["items"].items():
            total_demand[sku_id] += quantity
    capacity_rows = []
    for per_warehouse_capacity in (32, 40, 112):
        variant = copy.deepcopy(base_derived)
        variant["dataset_id"] = f"sensitivity_derived_abundant_capacity_{per_warehouse_capacity}"
        for warehouse in variant["warehouses"]:
            warehouse["inventory"] = dict(total_demand)
            warehouse["capacity_orders"] = per_warehouse_capacity
        baseline, milp = _run_pair(variant, repeats, time_limit)
        capacity_rows.append({
            "per_warehouse_capacity_orders": per_warehouse_capacity,
            "total_demand_stock_source": "derived total observed demand copied to each virtual warehouse",
            "baseline": baseline,
            "milp": milp,
            "comparison": _comparison(variant["dataset_id"], baseline, milp),
        })
    experiments["abundant_stock_capacity"] = capacity_rows
    return experiments


def _fmt(value: Any, digits: int = 2) -> str:
    if value is None:
        return "—"
    if isinstance(value, float):
        return f"{value:.{digits}f}"
    return str(value)


def _write_markdown(payload: dict[str, Any], reports_dir: Path) -> None:
    lines = [
        "# Experiment Results — Real-World UCI Online Retail Scenarios",
        "",
        "Generated by:",
        "",
        "```bash",
        "python -m logimind.data.real_world.experiment",
        "```",
        "",
        "## 1. Methodology",
        "",
        (f"- Fixed dataset files under `data/real_world/`, transformation version "
        f"`{payload['methodology']['transformation_version']}`."),
        ("- Algorithms: deterministic greedy `BASELINE` and SciPy/HiGHS `MILP` through "
        "`logimind.algorithms.optimize`, identical dataset snapshots, Policy A unchanged."),
        (f"- Time limit per solve: {payload['methodology']['time_limit_seconds']} seconds; "
        f"{payload['methodology']['repeats']} runs per algorithm/dataset; runtime is the median "
        "internal solver time in seconds."),
        ("- Costs are in GBP as declared in dataset metadata. Scenario A cost 0.0 is a structural "
        "placeholder, not observed freight. Scenario B costs are deterministic derived proxies; "
        "Scenario C/D costs are simulated/derived. No result is presented as observed real freight."),
        ("- Independent verification (`logimind.algorithms.result.verify`) was run explicitly on "
        "every complete solution."),
        ("- Relative cost improvement is computed only when both Baseline and MILP return complete "
        "feasible allocations and Baseline cost is positive."),
        "",
        "## 2. Main scenario comparison",
        "",
        "| Scenario | Algorithm | Status | Termination reason | Cost (GBP) | Assigned / total | Unassigned | Median runtime (s) | Gap | Capacity util mean/max (%) | Inventory util (%) | Independent verification |",
        "| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- | ---: | :--- |",
    ]
    for block in payload["scenarios"]:
        label = SCENARIO_LABELS[block["dataset_id"]]
        for algorithm in ("baseline", "milp"):
            row = block[algorithm]
            lines.append(
                f"| {label} | {algorithm.upper()} | {row['status']} | "
                f"{row['termination_reason']} | {_fmt(row['cost'])} | "
                f"{row['assigned_orders']} / {row['total_orders']} | {row['unassigned_orders']} | "
                f"{_fmt(row['runtime_median_seconds'], 6)} | {_fmt(row['mip_gap'], 4)} | "
                f"{_fmt(row['capacity_utilization_mean_pct'])} / "
                f"{_fmt(row['capacity_utilization_max_pct'])} | "
                f"{_fmt(row['inventory_utilization_pct'])} | {row['independent_verification']} |"
            )
    lines += [
        "",
        "### Baseline vs MILP comparison",
        "",
        "| Scenario | Comparable? | Baseline cost | MILP cost | Absolute difference | Relative improvement (%) | Note |",
        "| :--- | :--- | ---: | ---: | ---: | ---: | :--- |",
    ]
    for block in payload["scenarios"]:
        comp = block["comparison"]
        lines.append(
            f"| {SCENARIO_LABELS[block['dataset_id']]} | "
            f"{'yes' if comp['comparable'] else 'no'} | {_fmt(comp['baseline_cost'])} | "
            f"{_fmt(comp['milp_cost'])} | {_fmt(comp['cost_savings_absolute'])} | "
            f"{_fmt(comp['cost_savings_pct'], 4)} | {comp['note']} |"
        )
    lines += [
        "",
        "## 3. Sensitivity experiments",
        "",
        "### 3.1 Dataset size (derived deterministic scenario)",
        "",
        "| Orders | SKUs | Baseline status | MILP status | Baseline cost | MILP cost | Median MILP runtime (s) |",
        "| ---: | ---: | :--- | :--- | ---: | ---: | ---: |",
    ]
    for row in payload["sensitivity"]["dataset_size"]:
        lines.append(
            f"| {row['orders']} | {row['skus']} | {row['baseline']['status']} | "
            f"{row['milp']['status']} | {_fmt(row['baseline']['cost'])} | "
            f"{_fmt(row['milp']['cost'])} | {_fmt(row['milp']['runtime_median_seconds'], 6)} |"
        )
    lines += [
        "",
        "### 3.2 Resource buffer tightness (derived deterministic scenario, 112 orders)",
        "",
        "| Buffer % | Baseline status | MILP status | Baseline cost | MILP cost | Median MILP runtime (s) |",
        "| ---: | :--- | :--- | ---: | ---: | ---: |",
    ]
    for row in payload["sensitivity"]["resource_buffer"]:
        lines.append(
            f"| {row['buffer_pct'] * 100:.0f} | {row['baseline']['status']} | "
            f"{row['milp']['status']} | {_fmt(row['baseline']['cost'])} | "
            f"{_fmt(row['milp']['cost'])} | {_fmt(row['milp']['runtime_median_seconds'], 6)} |"
        )
    lines += [
        "",
        "### 3.3 Shipping-cost assumption sensitivity (derived deterministic scenario)",
        "",
        "| Cost rate | Baseline status | MILP status | Baseline cost | MILP cost | Relative improvement (%) |",
        "| ---: | :--- | :--- | ---: | ---: | ---: |",
    ]
    for row in payload["sensitivity"]["shipping_cost_assumption"]:
        lines.append(
            f"| {row['cost_rate']:.2f} | {row['baseline']['status']} | "
            f"{row['milp']['status']} | {_fmt(row['baseline']['cost'])} | "
            f"{_fmt(row['milp']['cost'])} | {_fmt(row['comparison']['cost_savings_pct'], 4)} |"
        )
    lines += [
        "",
        "### 3.4 SKU diversity / top-K coverage (derived deterministic scenario)",
        "",
        "| Top-K SKUs | Eligible orders | SKUs in dataset | Baseline status | MILP status | MILP cost | Median MILP runtime (s) |",
        "| ---: | ---: | ---: | :--- | :--- | ---: | ---: |",
    ]
    for row in payload["sensitivity"]["sku_diversity_topk"]:
        lines.append(
            f"| {row['top_k_skus']} | {row['orders']} | {row['skus_in_dataset']} | "
            f"{row['baseline']['status']} | {row['milp']['status']} | "
            f"{_fmt(row['milp']['cost'])} | {_fmt(row['milp']['runtime_median_seconds'], 6)} |"
        )
    lines += [
        "",
        "### 3.5 Controlled abundant-stock capacity sensitivity (derived deterministic scenario)",
        "",
        ("Each virtual warehouse receives total observed SKU demand and a per-warehouse order "
        "capacity shown below; this isolates capacity contention from inventory scarcity."),
        "",
        "| Capacity / warehouse | Baseline status | MILP status | Baseline cost | MILP cost | Absolute savings | Relative improvement (%) |",
        "| ---: | :--- | :--- | ---: | ---: | ---: | ---: |",
    ]
    for row in payload["sensitivity"]["abundant_stock_capacity"]:
        lines.append(
            f"| {row['per_warehouse_capacity_orders']} | {row['baseline']['status']} | "
            f"{row['milp']['status']} | {_fmt(row['baseline']['cost'])} | "
            f"{_fmt(row['milp']['cost'])} | {_fmt(row['comparison']['cost_savings_absolute'])} | "
            f"{_fmt(row['comparison']['cost_savings_pct'], 4)} |"
        )
    lines += [
        "",
        "## 4. Interpretation and limits",
        "",
        ("- Scenario A has one structural origin and zero-cost placeholder routes; both algorithms "
        "assign all observed orders, but it proves only data-flow compatibility, not multi-warehouse "
        "optimization or real freight savings."),
        ("- Scenarios B and C show that on tight derived/simulated resources the greedy Baseline "
        "can fail to complete all orders while MILP returns an optimal complete Policy A solution. "
        "Because Baseline did not produce a complete solution, no percentage savings are calculated."),
        ("- Scenario D confirms the solver reports `INFEASIBLE` (MILP) while Baseline reports "
        "`NO_SOLUTION_FOUND`; infeasibility is deliberately constructed via total capacity n-1."),
        ("- The abundant-stock capacity sensitivity shows a controlled condition where both "
        "algorithms complete and MILP avoids greedy capacity contention; this is a derived-cost "
        "proxy experiment, not evidence of real-world savings."),
        ("- Runtime measurements on this machine cover 112 orders x 4 virtual warehouses and "
        "do not imply production scalability or real-time service levels."),
        "",
    ]
    (reports_dir / "EXPERIMENT_RESULTS.md").write_text("\n".join(lines), encoding="utf-8")


def run_experiments(
    data_dir: Path,
    reports_dir: Path,
    repeats: int = 3,
    time_limit: float = 30.0,
) -> dict[str, Any]:
    scenarios = []
    for dataset_id in SCENARIO_ORDER:
        path = data_dir / f"{dataset_id}.json"
        dataset = json.loads(path.read_text(encoding="utf-8"))
        baseline, milp = _run_pair(dataset, repeats, time_limit)
        scenarios.append({
            "dataset_id": dataset_id,
            "dimensions": {
                "warehouses": len(dataset["warehouses"]),
                "orders": len(dataset["orders"]),
                "skus": len(dataset["skus"]),
            },
            "baseline": baseline,
            "milp": milp,
            "comparison": _comparison(dataset_id, baseline, milp),
        })
    sensitivity = _sensitivity_experiments(data_dir, reports_dir, repeats, time_limit)
    payload = {
        "methodology": {
            "transformation_version": "1.0.0",
            "repeats": repeats,
            "time_limit_seconds": time_limit,
            "policy": "A",
            "solver": "SciPy milp / HiGHS",
            "cost_currency": "GBP (derived/simulated except Scenario A placeholder 0.0)",
        },
        "scenarios": scenarios,
        "sensitivity": sensitivity,
    }
    reports_dir.mkdir(parents=True, exist_ok=True)
    (reports_dir / "experiment_results.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    _write_markdown(payload, reports_dir)
    return payload


def main() -> int:
    parser = argparse.ArgumentParser(description="Run real-world scenario experiments.")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data" / "real_world")
    parser.add_argument("--reports-dir", type=Path, default=ROOT / "reports" / "real-world-data")
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--time-limit", type=float, default=30.0)
    args = parser.parse_args()
    if args.repeats < 1 or args.time_limit <= 0:
        print("[ERROR] repeats must be >= 1 and time-limit > 0", file=sys.stderr)
        return 1
    try:
        payload = run_experiments(
            data_dir=args.data_dir,
            reports_dir=args.reports_dir,
            repeats=args.repeats,
            time_limit=args.time_limit,
        )
    except (OSError, ValueError, RuntimeError, AssertionError) as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1
    for block in payload["scenarios"]:
        print(
            f"{block['dataset_id']}: BASELINE={block['baseline']['status']} "
            f"MILP={block['milp']['status']} "
            f"cost={block['milp']['cost']} "
            f"savings_pct={block['comparison']['cost_savings_pct']}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
