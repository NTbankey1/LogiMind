from math import isfinite
from typing import Any
from uuid import uuid4

from logimind.algorithms import optimize
from logimind.algorithms.optimizer import validate_dataset

from .config import (
    get_default_solver_time_limit_seconds,
    get_max_dataset_orders,
    get_max_dataset_skus,
    get_max_dataset_warehouses,
    get_max_solver_time_limit_seconds,
)


def validate_run_request(body: dict[str, Any]) -> list[dict[str, str]]:
    errors: list[dict[str, str]] = []
    has_id = bool(body.get("dataset_id"))
    has_dataset = body.get("dataset") is not None

    if has_id == has_dataset:
        errors.append({
            "field": "dataset_id / dataset",
            "issue": "Exactly one of dataset_id or dataset is required",
        })

    algo = str(body.get("algorithm", "")).upper()
    if algo not in ("BASELINE", "MILP"):
        errors.append({
            "field": "algorithm",
            "issue": "Must be BASELINE or MILP",
        })

    params = body.get("parameters")
    if params is None:
        params = {}
    if not isinstance(params, dict):
        errors.append({
            "field": "parameters",
            "issue": "Must be an object",
        })
        return errors

    if "time_limit_seconds" in params and params["time_limit_seconds"] is not None:
        tl = params["time_limit_seconds"]
        try:
            tl_value = (
                None
                if isinstance(tl, bool) or not isinstance(tl, (int, float))
                else float(tl)
            )
        except OverflowError:
            tl_value = None
        if tl_value is None or not isfinite(tl_value) or tl_value <= 0:
            errors.append({
                "field": "parameters.time_limit_seconds",
                "issue": "Must be a positive finite number",
            })
        else:
            max_limit = get_max_solver_time_limit_seconds()
            if tl_value > max_limit:
                errors.append({
                    "field": "parameters.time_limit_seconds",
                    "issue": f"Must not exceed {max_limit:g} seconds",
                })

    if "seed" in params and params["seed"] is not None:
        seed = params["seed"]
        if isinstance(seed, bool) or not isinstance(seed, int):
            errors.append({
                "field": "parameters.seed",
                "issue": "Must be an integer",
            })

    return errors


def validate_dataset_dimensions(dataset: dict[str, Any]) -> list[dict[str, str]]:
    """Enforce configurable dataset size limits before solving."""
    checks = (
        ("warehouses", get_max_dataset_warehouses()),
        ("orders", get_max_dataset_orders()),
        ("skus", get_max_dataset_skus()),
    )
    errors: list[dict[str, str]] = []
    for field, limit in checks:
        items = dataset.get(field)
        if isinstance(items, list) and len(items) > limit:
            errors.append({
                "field": f"dataset.{field}",
                "issue": f"Must contain at most {limit} items (found {len(items)})",
            })
    return errors


def validate_dataset_payload(dataset: Any) -> list[dict[str, str]]:
    """Validate an inline or stored dataset before solving or persisting it."""
    valid, errors = validate_dataset(dataset)
    if not valid:
        return [{"field": "dataset", "issue": str(error)} for error in errors]
    return validate_dataset_dimensions(dataset)


def run_single_allocation(dataset: dict[str, Any], algorithm: str, parameters: dict[str, Any]) -> dict[str, Any]:
    algo_upper = algorithm.upper()
    raw_time_limit = parameters.get("time_limit_seconds")
    time_limit = (
        get_default_solver_time_limit_seconds()
        if raw_time_limit is None
        else float(raw_time_limit)
    )

    raw = optimize(dataset, algo_upper, time_limit_seconds=time_limit)
    status = raw.get("status", "ERROR")
    reason = raw.get("termination_reason", "UNKNOWN")

    # Tuyệt đối không ép NO_SOLUTION_FOUND / timeout thành INFEASIBLE
    if status == "ERROR" and reason == "TIMEOUT":
        status = "NO_SOLUTION_FOUND"

    summary = dict(raw.get("summary", {}))
    total_orders = summary.get("total_orders")
    assigned_orders = summary.get("assigned_orders", 0)
    if isinstance(total_orders, (int, float)) and isinstance(assigned_orders, (int, float)):
        summary["unassigned_orders"] = max(0, int(total_orders) - int(assigned_orders))
    else:
        summary.setdefault("unassigned_orders", None)
    summary.setdefault("solve_time_seconds", 0.0)

    run_id = f"run-{uuid4().hex[:12]}"
    payload: dict[str, Any] = {
        "run_id": run_id,
        "dataset_id": raw.get("dataset_id") or dataset.get("dataset_id"),
        "policy": "A",
        "algorithm": algo_upper,
        "status": status,
        "termination_reason": reason,
        "summary": summary,
        "warehouse_utilization": raw.get("warehouse_utilization", []),
        "allocations": raw.get("allocations", []),
        "diagnostics": raw.get("diagnostics", {}),
    }
    return payload


def compare_algorithms(dataset: dict[str, Any], parameters: dict[str, Any]) -> dict[str, Any]:
    base_run = run_single_allocation(dataset, "BASELINE", parameters)
    milp_run = run_single_allocation(dataset, "MILP", parameters)

    base_summary = base_run.get("summary") or {}
    milp_summary = milp_run.get("summary") or {}

    base_ok = base_run.get("status") in ("OPTIMAL", "FEASIBLE") and base_summary.get("shipping_cost") is not None
    milp_ok = milp_run.get("status") in ("OPTIMAL", "FEASIBLE") and milp_summary.get("shipping_cost") is not None

    if base_ok and milp_ok:
        b_cost = float(base_summary["shipping_cost"])
        m_cost = float(milp_summary["shipping_cost"])
        abs_saving = round(b_cost - m_cost, 6)
        pct_saving = round(((b_cost - m_cost) / b_cost) * 100.0, 4) if b_cost > 0 else 0.0
        if abs(abs_saving) < 1e-9:
            winner = "TIE"
        elif abs_saving > 0:
            winner = "MILP"
        else:
            winner = "BASELINE"
        comparison = {
            "cost_savings_absolute": abs_saving,
            "cost_savings_pct": pct_saving,
            "winner": winner,
        }
    elif milp_ok:
        comparison = {
            "cost_savings_absolute": None,
            "cost_savings_pct": None,
            "winner": "MILP",
        }
    elif base_ok:
        comparison = {
            "cost_savings_absolute": None,
            "cost_savings_pct": None,
            "winner": "BASELINE",
        }
    else:
        comparison = {
            "cost_savings_absolute": None,
            "cost_savings_pct": None,
            "winner": "NONE",
        }

    return {
        "dataset_id": dataset.get("dataset_id"),
        "policy": "A",
        "baseline": {
            "run_id": base_run["run_id"],
            "status": base_run["status"],
            "termination_reason": base_run["termination_reason"],
            "shipping_cost": base_summary.get("shipping_cost"),
            "assigned_orders": base_summary.get("assigned_orders"),
            "unassigned_orders": base_summary.get("unassigned_orders"),
            "solve_time_seconds": base_summary.get("solve_time_seconds"),
            "summary": base_summary,
            "allocations": base_run.get("allocations", []),
            "warehouse_utilization": base_run.get("warehouse_utilization", []),
            "diagnostics": base_run.get("diagnostics", {}),
        },
        "milp": {
            "run_id": milp_run["run_id"],
            "status": milp_run["status"],
            "termination_reason": milp_run["termination_reason"],
            "shipping_cost": milp_summary.get("shipping_cost"),
            "assigned_orders": milp_summary.get("assigned_orders"),
            "unassigned_orders": milp_summary.get("unassigned_orders"),
            "solve_time_seconds": milp_summary.get("solve_time_seconds"),
            "summary": milp_summary,
            "allocations": milp_run.get("allocations", []),
            "warehouse_utilization": milp_run.get("warehouse_utilization", []),
            "diagnostics": milp_run.get("diagnostics", {}),
        },
        "comparison": comparison,
    }
