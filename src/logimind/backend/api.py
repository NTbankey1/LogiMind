# src/logimind/backend/api.py
from datetime import datetime, timezone
from typing import Any
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from .config import get_db_path
from .db import get_dataset_by_id, list_datasets, save_run, upsert_dataset
from .services import compare_algorithms, run_single_allocation, validate_run_request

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
            "VALIDATION_ERROR",
            f"Dataset '{dataset_id}' not found",
            status_code=400,
            details=[{"field": "dataset_id", "issue": "Unknown dataset_id"}],
        )
    return ok_response(dataset)


@router.post("/allocations/run")
async def run_allocation(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        return err_response("VALIDATION_ERROR", "Invalid JSON body", status_code=400)

    if not isinstance(body, dict):
        return err_response("VALIDATION_ERROR", "Request body must be a JSON object", status_code=400)

    errors = validate_run_request(body)
    if errors:
        return err_response("VALIDATION_ERROR", "Request failed validation", status_code=400, details=errors)

    db_path = get_db_path()
    if body.get("dataset_id"):
        dataset = get_dataset_by_id(db_path, body["dataset_id"])
        if dataset is None:
            return err_response(
                "VALIDATION_ERROR",
                f"Dataset '{body['dataset_id']}' not found",
                status_code=400,
                details=[{"field": "dataset_id", "issue": "Dataset not found"}],
            )
    else:
        dataset = body["dataset"]
        if isinstance(dataset, dict) and dataset.get("dataset_id"):
            upsert_dataset(db_path, dataset)

    parameters = body.get("parameters") or {}
    algorithm = str(body["algorithm"]).upper()

    payload = run_single_allocation(dataset, algorithm, parameters)
    save_run(db_path, payload, parameters)

    diag_errors = (payload.get("diagnostics") or {}).get("errors")
    if payload["status"] == "ERROR" and payload["termination_reason"] == "VALIDATION_ERROR":
        details = [{"field": "dataset", "issue": str(e)} for e in diag_errors] if isinstance(diag_errors, list) else []
        return err_response("VALIDATION_ERROR", "Dataset failed Policy A validation", status_code=400, details=details)

    if payload["status"] == "INFEASIBLE":
        return err_response("INFEASIBLE", "No complete Policy A allocation exists", status_code=422)

    if payload["status"] == "ERROR":
        return err_response("SOLVER_ERROR", "Solver execution failed", status_code=500)

    # OPTIMAL, FEASIBLE, NO_SOLUTION_FOUND đều trả HTTP 200 theo contract
    return ok_response(payload)


@router.post("/allocations/compare")
async def compare_allocation(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        return err_response("VALIDATION_ERROR", "Invalid JSON body", status_code=400)

    if not isinstance(body, dict):
        return err_response("VALIDATION_ERROR", "Request body must be a JSON object", status_code=400)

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

    parameters = body.get("parameters") or {}
    if not isinstance(parameters, dict):
        return err_response("VALIDATION_ERROR", "parameters must be an object", status_code=400)

    # Kiểm tra qua validate_run_request với algorithm="BASELINE"
    val_errors = [
        e for e in validate_run_request({**body, "algorithm": "BASELINE"})
        if e["field"] != "algorithm"
    ]
    if val_errors:
        return err_response("VALIDATION_ERROR", "Invalid parameters", status_code=400, details=val_errors)

    comparison_payload = compare_algorithms(dataset, parameters)
    return ok_response(comparison_payload)