from math import isfinite
from typing import Any
from uuid import uuid4

from logimind.algorithms import optimize
from logimind.algorithms.optimizer import validate_dataset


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
        if isinstance(tl, bool) or not isinstance(tl, (int, float)) or not isfinite(tl) or tl <= 0:
            errors.append({
                "field": "parameters.time_limit_seconds",
                "issue": "Must be a positive finite number",
            })

    if "seed" in params and params["seed"] is not None:
        seed = params["seed"]
        if isinstance(seed, bool) or not isinstance(seed, int):
            errors.append({
                "field": "parameters.seed",
                "issue": "Must be an integer",
            })

    return errors


def validate_dataset_payload(dataset: Any) -> list[dict[str, str]]:
    """Validate an inline or stored dataset before solving or persisting it."""
    valid, errors = validate_dataset(dataset)
    if valid:
        return []
    return [{"field": "dataset", "issue": str(error)} for error in errors]


def run_single_allocation(dataset: dict[str, Any], algorithm: str, parameters: dict[str, Any]) -> dict[str, Any]:
    algo_upper = algorithm.upper()
    time_limit = float(parameters.get("time_limit_seconds", 30.0))

    raw = optimize(dataset, algo_upper, time_limit_seconds=time_limit)
    status = raw.get("status", "ERROR")
    reason = raw.get("termination_reason", "UNKNOWN")

    # Tuyệt đối không ép NO_SOLUTION_FOUND / timeout thành INFEASIBLE
    if status == "ERROR" and reason == "TIMEOUT":
        status = "NO_SOLUTION_FOUND"

    run_id = f"run-{uuid4().hex[:12]}"
    payload: dict[str, Any] = {
        "run_id": run_id,
        "dataset_id": raw.get("dataset_id") or dataset.get("dataset_id"),
        "policy": "A",
        "algorithm": algo_upper,
        "status": status,
        "termination_reason": reason,
        "summary": raw.get("summary", {}),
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
        comparison = {
            "cost_savings_absolute": abs_saving,
            "cost_savings_pct": pct_saving,
        }
    else:
        comparison = {
            "cost_savings_absolute": None,
            "cost_savings_pct": None,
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
            "solve_time_seconds": milp_summary.get("solve_time_seconds"),
            "summary": milp_summary,
            "allocations": milp_run.get("allocations", []),
            "warehouse_utilization": milp_run.get("warehouse_utilization", []),
            "diagnostics": milp_run.get("diagnostics", {}),
        },
        "comparison": comparison,
    }
