# src/logimind/backend/api.py
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from .config import get_db_path
from .db import (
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


async def _parse_json_object(request: Request) -> tuple[dict[str, Any] | None, JSONResponse | None]:
    try:
        body = await request.json()
    except (ValueError, UnicodeDecodeError):
        return None, err_response("VALIDATION_ERROR", "Invalid JSON body", status_code=400)
    if not isinstance(body, dict):
        return None, err_response("VALIDATION_ERROR", "Request body must be a JSON object", status_code=400)
    return body, None


@router.get("/health")
def health_check() -> JSONResponse:
    db_path = get_db_path()
    db_status = "connected" if db_path.exists() else "initialized"
    return ok_response({
        "status": "UP",
        "version": "0.1.0",
        "solver_backend": "logimind.algorithms",
        "database": db_status,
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
    return ok_response(dataset)


@router.get("/runs")
def get_runs(limit: int = 50, dataset_id: str | None = None) -> JSONResponse:
    if limit < 1 or limit > 200:
        return err_response(
            "VALIDATION_ERROR",
            "Request failed validation",
            status_code=400,
            details=[{"field": "limit", "issue": "Must be between 1 and 200"}],
        )
    return ok_response(list_runs(get_db_path(), limit=limit, dataset_id=dataset_id))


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
    save_run(db_path, payload, parameters)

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
        save_run(db_path, run_payload, parameters)

    return ok_response(comparison_payload)
