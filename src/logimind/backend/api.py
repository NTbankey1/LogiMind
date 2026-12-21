# src/logimind/backend/api.py
import copy
import json
import math
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from .config import get_db_path, get_max_request_body_bytes
from .constraints import build_constraint_report, classify_dataset, is_synthetic_dataset
from .db import (
    check_database,
    count_runs,
    get_dataset_by_id,
    get_run,
    list_datasets,
    list_runs,
    save_run,
    upsert_dataset,
)
from .services import (
    compare_algorithms,
    run_single_allocation,
    validate_dataset_payload,
    validate_run_request,
)

router = APIRouter(prefix="/api/v1")
API_VERSION = "0.1.0"
SOLVER_BACKEND = "logimind.algorithms"


def now_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def ok_response(data: Any, message: str = "Operation completed successfully", status_code: int = 200) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "success": True,
            "data": data,
            "message": message,
            "timestamp": now_utc(),
        },
    )


def err_response(code: str, message: str, status_code: int, details: list[dict[str, str]] | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "success": False,
            "error": {
                "code": code,
                "message": message,
                "details": details or [],
            },
            "timestamp": now_utc(),
        },
    )


def _payload_too_large(max_bytes: int) -> JSONResponse:
    return err_response(
        "PAYLOAD_TOO_LARGE",
        "Request body exceeds maximum allowed size",
        status_code=413,
        details=[{"field": "body", "issue": f"Must not exceed {max_bytes} bytes"}],
    )


async def _read_limited_body(request: Request) -> tuple[bytes | None, JSONResponse | None]:
    max_bytes = get_max_request_body_bytes()
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            declared_length = int(content_length)
        except ValueError:
            declared_length = -1
        if declared_length < 0:
            return None, err_response(
                "VALIDATION_ERROR",
                "Invalid Content-Length header",
                status_code=400,
                details=[{"field": "content-length", "issue": "Must be a non-negative integer"}],
            )
        if declared_length > max_bytes:
            return None, _payload_too_large(max_bytes)

    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > max_bytes:
            return None, _payload_too_large(max_bytes)
        chunks.append(chunk)
    return b"".join(chunks), None


async def _parse_json_object(request: Request) -> tuple[dict[str, Any] | None, JSONResponse | None]:
    raw_body, error_response = await _read_limited_body(request)
    if error_response is not None:
        return None, error_response
    assert raw_body is not None
    try:
        body = json.loads(raw_body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None, err_response("VALIDATION_ERROR", "Invalid JSON body", status_code=400)
    if not isinstance(body, dict):
        return None, err_response("VALIDATION_ERROR", "Request body must be a JSON object", status_code=400)
    return body, None


def _service_unavailable(detail: str | None) -> JSONResponse:
    return err_response(
        "SERVICE_UNAVAILABLE",
        "Database readiness check failed",
        status_code=503,
        details=[{"field": "database", "issue": detail or "Database is unavailable"}],
    )


@router.get("/health/live")
def liveness_check() -> JSONResponse:
    return ok_response({
        "status": "UP",
        "version": API_VERSION,
        "solver_backend": SOLVER_BACKEND,
        "liveness": "UP",
    })


@router.get("/health/ready")
def readiness_check() -> JSONResponse:
    db_healthy, detail = check_database(get_db_path())
    if not db_healthy:
        return _service_unavailable(detail)
    return ok_response({
        "status": "READY",
        "version": API_VERSION,
        "solver_backend": SOLVER_BACKEND,
        "database": "connected",
        "readiness": "READY",
    })


@router.get("/health")
def health_check() -> JSONResponse:
    db_healthy, detail = check_database(get_db_path())
    if not db_healthy:
        return _service_unavailable(detail)
    db_path = get_db_path()
    return ok_response({
        "status": "UP",
        "version": API_VERSION,
        "policy": "A",
        "database": "connected",
        "solver_backend": SOLVER_BACKEND,
        "solver_engine": f"{SOLVER_BACKEND} (SciPy/HiGHS)",
        "datasets_count": len(list_datasets(db_path)),
        "runs_count": count_runs(db_path),
        "liveness": "UP",
        "readiness": "READY",
    })


@router.get("/datasets")
def get_datasets() -> JSONResponse:
    items = list_datasets(get_db_path())
    return ok_response(items)


@router.get("/datasets/{dataset_id}")
def get_dataset_detail(dataset_id: str) -> JSONResponse:
    dataset = get_dataset_by_id(get_db_path(), dataset_id)
    if dataset is None:
        return err_response(
            "NOT_FOUND",
            f"Dataset '{dataset_id}' not found",
            status_code=404,
            details=[{"field": "dataset_id", "issue": "Unknown dataset_id"}],
        )
    detail = dict(dataset)
    detail["dataset_kind"] = classify_dataset(dataset)
    detail["is_synthetic"] = is_synthetic_dataset(dataset)
    detail["constraint_preview"] = build_constraint_report(dataset)
    return ok_response(detail)


@router.get("/runs")
def get_runs(
    limit: int = 50,
    dataset_id: str | None = None,
    algorithm: str | None = None,
) -> JSONResponse:
    if limit < 1 or limit > 200:
        return err_response(
            "VALIDATION_ERROR",
            "Request failed validation",
            status_code=400,
            details=[{"field": "limit", "issue": "Must be between 1 and 200"}],
        )
    if algorithm is not None and algorithm.upper() not in ("BASELINE", "MILP"):
        return err_response(
            "VALIDATION_ERROR",
            "Request failed validation",
            status_code=400,
            details=[{"field": "algorithm", "issue": "Must be BASELINE or MILP"}],
        )
    return ok_response(
        list_runs(
            get_db_path(),
            limit=limit,
            dataset_id=dataset_id,
            algorithm=algorithm,
        )
    )


@router.get("/runs/{run_id}")
def get_run_detail(run_id: str) -> JSONResponse:
    run = get_run(get_db_path(), run_id)
    if run is None:
        return err_response(
            "NOT_FOUND",
            f"Run '{run_id}' not found",
            status_code=404,
            details=[{"field": "run_id", "issue": "Unknown run_id"}],
        )
    return ok_response(run)


@router.post("/allocations/run")
async def run_allocation(request: Request) -> JSONResponse:
    body, error_response = await _parse_json_object(request)
    if error_response is not None:
        return error_response
    assert body is not None

    errors = validate_run_request(body)
    if errors:
        return err_response("VALIDATION_ERROR", "Request failed validation", status_code=400, details=errors)

    db_path = get_db_path()
    is_inline = not body.get("dataset_id")
    if is_inline:
        dataset = body["dataset"]
    else:
        dataset = get_dataset_by_id(db_path, body["dataset_id"])
        if dataset is None:
            return err_response(
                "VALIDATION_ERROR",
                f"Dataset '{body['dataset_id']}' not found",
                status_code=400,
                details=[{"field": "dataset_id", "issue": "Dataset not found"}],
            )

    dataset_errors = validate_dataset_payload(dataset)
    if dataset_errors:
        return err_response(
            "VALIDATION_ERROR",
            "Dataset failed Policy A validation",
            status_code=400,
            details=dataset_errors,
        )

    payload = run_single_allocation(dataset, str(body["algorithm"]).upper(), body.get("parameters") or {})

    # Validation errors must never mutate the datasets table or crash the API.
    if payload["status"] == "ERROR" and payload["termination_reason"] == "VALIDATION_ERROR":
        diag_errors = (payload.get("diagnostics") or {}).get("errors")
        details = (
            [{"field": "dataset", "issue": str(error)} for error in diag_errors]
            if isinstance(diag_errors, list)
            else []
        )
        return err_response(
            "VALIDATION_ERROR",
            "Dataset failed Policy A validation",
            status_code=400,
            details=details,
        )

    if is_inline:
        upsert_dataset(db_path, dataset)

    parameters = body.get("parameters") or {}
    payload["created_at"] = save_run(db_path, payload, parameters)

    if payload["status"] == "INFEASIBLE":
        return err_response("INFEASIBLE", "No complete Policy A allocation exists", status_code=422)

    if payload["status"] == "ERROR":
        return err_response("SOLVER_ERROR", "Solver execution failed", status_code=500)

    # OPTIMAL, FEASIBLE, NO_SOLUTION_FOUND đều trả HTTP 200 theo contract
    return ok_response(payload)


@router.post("/allocations/compare")
async def compare_allocation(request: Request) -> JSONResponse:
    body, error_response = await _parse_json_object(request)
    if error_response is not None:
        return error_response
    assert body is not None

    has_id = bool(body.get("dataset_id"))
    has_dataset = body.get("dataset") is not None
    if has_id == has_dataset:
        return err_response(
            "VALIDATION_ERROR",
            "Exactly one of dataset_id or dataset is required",
            status_code=400,
            details=[{"field": "dataset_id / dataset", "issue": "Provide either dataset_id or dataset"}],
        )

    db_path = get_db_path()
    if has_id:
        dataset = get_dataset_by_id(db_path, body["dataset_id"])
        if dataset is None:
            return err_response(
                "VALIDATION_ERROR",
                f"Dataset '{body['dataset_id']}' not found",
                status_code=400,
            )
    else:
        dataset = body["dataset"]

    parameters = body.get("parameters")
    if parameters is None:
        parameters = {}
    if not isinstance(parameters, dict):
        return err_response("VALIDATION_ERROR", "parameters must be an object", status_code=400)

    # Reuse the run-request validation for parameters while allowing both algorithms.
    val_errors = [
        e for e in validate_run_request({**body, "algorithm": "BASELINE"})
        if e["field"] != "algorithm"
    ]
    if val_errors:
        return err_response("VALIDATION_ERROR", "Invalid parameters", status_code=400, details=val_errors)

    dataset_errors = validate_dataset_payload(dataset)
    if dataset_errors:
        return err_response(
            "VALIDATION_ERROR",
            "Dataset failed Policy A validation",
            status_code=400,
            details=dataset_errors,
        )

    if not has_id:
        upsert_dataset(db_path, dataset)

    comparison_payload = compare_algorithms(dataset, parameters)

    for side_key, algorithm in (("baseline", "BASELINE"), ("milp", "MILP")):
        side = comparison_payload[side_key]
        run_payload = {
            "run_id": side["run_id"],
            "dataset_id": comparison_payload["dataset_id"],
            "policy": "A",
            "algorithm": algorithm,
            "status": side["status"],
            "termination_reason": side["termination_reason"],
            "summary": side["summary"],
            "warehouse_utilization": side["warehouse_utilization"],
            "allocations": side["allocations"],
            "diagnostics": side["diagnostics"],
        }
        created_at = save_run(db_path, run_payload, parameters)
        comparison_payload[side_key]["created_at"] = created_at

    return ok_response(comparison_payload)


@router.post("/allocations/simulate")
async def simulate_allocation(request: Request) -> JSONResponse:
    body, error_response = await _parse_json_object(request)
    if error_response is not None:
        return error_response
    assert body is not None

    dataset_id = body.get("dataset_id")
    if not isinstance(dataset_id, str) or not dataset_id:
        return err_response(
            "VALIDATION_ERROR",
            "dataset_id is required",
            status_code=400,
            details=[{"field": "dataset_id", "issue": "Must be a non-empty string"}],
        )

    db_path = get_db_path()
    original = get_dataset_by_id(db_path, dataset_id)
    if original is None:
        return err_response(
            "VALIDATION_ERROR",
            f"Dataset '{dataset_id}' not found",
            status_code=400,
            details=[{"field": "dataset_id", "issue": "Dataset not found"}],
        )

    raw_time_limit = body.get("time_limit_seconds")
    time_limit = 15.0
    if raw_time_limit is not None:
        if isinstance(raw_time_limit, bool) or not isinstance(raw_time_limit, (int, float)):
            return err_response(
                "VALIDATION_ERROR",
                "time_limit_seconds must be a positive number",
                status_code=400,
                details=[{"field": "time_limit_seconds", "issue": "Must be a positive number"}],
            )
        if not math.isfinite(raw_time_limit) or raw_time_limit <= 0:
            return err_response(
                "VALIDATION_ERROR",
                "time_limit_seconds must be a positive number",
                status_code=400,
                details=[{"field": "time_limit_seconds", "issue": "Must be a positive number"}],
            )
        time_limit = min(30.0, float(raw_time_limit))

    overrides = body.get("capacity_overrides")
    if overrides is None:
        overrides = {}
    if not isinstance(overrides, dict):
        return err_response(
            "VALIDATION_ERROR",
            "capacity_overrides must be an object",
            status_code=400,
            details=[{"field": "capacity_overrides", "issue": "Must be an object"}],
        )

    disabled = body.get("disabled_warehouses")
    if disabled is None:
        disabled = []
    if not isinstance(disabled, list):
        return err_response(
            "VALIDATION_ERROR",
            "disabled_warehouses must be an array",
            status_code=400,
            details=[{"field": "disabled_warehouses", "issue": "Must be an array"}],
        )
    disabled_set = {str(item) for item in disabled}

    simulated = copy.deepcopy(original)
    for warehouse in simulated.get("warehouses", []):
        warehouse_id = warehouse.get("warehouse_id")
        if warehouse_id in disabled_set:
            warehouse["capacity_orders"] = 0
        elif warehouse_id in overrides:
            raw_capacity = overrides[warehouse_id]
            try:
                numeric = float(raw_capacity)
            except (TypeError, ValueError):
                numeric = float(warehouse.get("capacity_orders", 0))
            if not math.isfinite(numeric) or numeric < 0:
                numeric = float(warehouse.get("capacity_orders", 0))
            warehouse["capacity_orders"] = int(numeric)

    parameters = {"time_limit_seconds": time_limit}
    original_milp = run_single_allocation(original, "MILP", parameters)
    simulated_milp = run_single_allocation(simulated, "MILP", parameters)
    simulated_baseline = run_single_allocation(simulated, "BASELINE", parameters)

    original_ok = (
        original_milp["status"] in ("OPTIMAL", "FEASIBLE")
        and original_milp["summary"].get("shipping_cost") is not None
    )
    simulated_ok = (
        simulated_milp["status"] in ("OPTIMAL", "FEASIBLE")
        and simulated_milp["summary"].get("shipping_cost") is not None
    )

    rerouted_orders: list[dict[str, Any]] = []
    if original_ok and simulated_ok:
        original_alloc = {item["order_id"]: item for item in original_milp["allocations"]}
        for item in simulated_milp["allocations"]:
            prior = original_alloc.get(item["order_id"])
            if prior and prior["warehouse_id"] != item["warehouse_id"]:
                rerouted_orders.append({
                    "order_id": item["order_id"],
                    "original_warehouse": prior["warehouse_id"],
                    "simulated_warehouse": item["warehouse_id"],
                    "original_cost": prior["shipping_cost"],
                    "simulated_cost": item["shipping_cost"],
                    "delta_cost": round(item["shipping_cost"] - prior["shipping_cost"], 6),
                })
        rerouted_orders.sort(key=lambda item: abs(item["delta_cost"]), reverse=True)

    original_cost = original_milp["summary"].get("shipping_cost") if original_ok else None
    simulated_cost = simulated_milp["summary"].get("shipping_cost") if simulated_ok else None
    delta_cost = (
        round(simulated_cost - original_cost, 6)
        if original_cost is not None and simulated_cost is not None
        else None
    )
    delta_pct = (
        round((delta_cost / original_cost) * 100.0, 2)
        if original_cost is not None and original_cost > 0 and delta_cost is not None
        else None
    )

    return ok_response({
        "dataset_id": dataset_id,
        "original_milp": original_milp,
        "simulated_milp": simulated_milp,
        "simulated_baseline": simulated_baseline,
        "original_total_capacity": sum(
            int(warehouse.get("capacity_orders", 0))
            for warehouse in original.get("warehouses", [])
        ),
        "simulated_total_capacity": sum(
            int(warehouse.get("capacity_orders", 0))
            for warehouse in simulated.get("warehouses", [])
        ),
        "delta_cost": delta_cost,
        "delta_pct": delta_pct,
        "rerouted_orders": rerouted_orders,
        "status_changed": original_milp["status"] != simulated_milp["status"],
    })


@router.post("/benchmarks/run-all")
async def run_all_benchmarks() -> JSONResponse:
    db_path = get_db_path()
    parameters = {"time_limit_seconds": 30}
    rows: list[dict[str, Any]] = []
    summaries = list_datasets(db_path)
    for summary in summaries:
        dataset = get_dataset_by_id(db_path, summary["dataset_id"])
        if dataset is None:
            continue
        base_run = run_single_allocation(dataset, "BASELINE", parameters)
        milp_run = run_single_allocation(dataset, "MILP", parameters)
        save_run(db_path, base_run, parameters)
        save_run(db_path, milp_run, parameters)

        base_summary = base_run["summary"]
        milp_summary = milp_run["summary"]
        base_ok = (
            base_run["status"] in ("OPTIMAL", "FEASIBLE")
            and base_summary.get("shipping_cost") is not None
        )
        milp_ok = (
            milp_run["status"] in ("OPTIMAL", "FEASIBLE")
            and milp_summary.get("shipping_cost") is not None
        )
        savings_abs = None
        savings_pct = None
        winner = "NONE"
        if base_ok and milp_ok:
            base_cost = float(base_summary["shipping_cost"])
            milp_cost = float(milp_summary["shipping_cost"])
            savings_abs = round(base_cost - milp_cost, 6)
            savings_pct = (
                round((savings_abs / base_cost) * 100.0, 4) if base_cost > 0 else 0.0
            )
            if abs(savings_abs) < 1e-9:
                winner = "TIE"
            else:
                winner = "MILP" if savings_abs > 0 else "BASELINE"
        elif milp_ok:
            winner = "MILP"
        elif base_ok:
            winner = "BASELINE"

        rows.append({
            "dataset_id": summary["dataset_id"],
            "name": summary["name"],
            "dataset_kind": summary["dataset_kind"],
            "num_orders": summary["num_orders"],
            "num_warehouses": summary["num_warehouses"],
            "num_skus": summary["num_skus"],
            "total_capacity": summary["total_capacity"],
            "baseline_status": base_run["status"],
            "baseline_cost": base_summary.get("shipping_cost"),
            "baseline_time_seconds": float(base_summary.get("solve_time_seconds") or 0.0),
            "milp_status": milp_run["status"],
            "milp_cost": milp_summary.get("shipping_cost"),
            "milp_time_seconds": float(milp_summary.get("solve_time_seconds") or 0.0),
            "savings_abs": savings_abs,
            "savings_pct": savings_pct,
            "winner": winner,
        })

    return ok_response({
        "total_datasets": len(rows),
        "executed_runs": len(rows) * 2,
        "rows": rows,
    })
