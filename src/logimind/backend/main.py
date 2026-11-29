from typing import Any, Dict, Literal, Optional
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from src.logimind.algorithms.optimizer import optimize
from src.logimind.backend.database import (
    get_dataset_by_id,
    init_db,
    list_datasets,
    save_allocation_run,
    upsert_dataset,
)

app = FastAPI(title="LogiMind Backend API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RunAllocationRequest(BaseModel):
    dataset_id: Optional[str] = None
    dataset: Optional[Dict[str, Any]] = None
    algorithm: Literal["BASELINE", "MILP"] = "BASELINE"
    time_limit_seconds: float = Field(default=30.0, gt=0)


class CompareAllocationRequest(BaseModel):
    dataset_id: Optional[str] = None
    dataset: Optional[Dict[str, Any]] = None
    time_limit_seconds: float = Field(default=30.0, gt=0)


@app.on_event("startup")
def on_startup() -> None:
    init_db()


def _resolve_dataset(dataset_id: Optional[str], dataset_payload: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    if dataset_payload is not None:
        if not isinstance(dataset_payload, dict):
            raise HTTPException(
                status_code=400,
                detail={"error_code": "VALIDATION_ERROR", "message": "dataset must be a JSON object"},
            )
        resolved_id = upsert_dataset(dict(dataset_payload))
        stored = get_dataset_by_id(resolved_id)
        return stored if stored is not None else dataset_payload

    if not dataset_id:
        raise HTTPException(
            status_code=400,
            detail={"error_code": "VALIDATION_ERROR", "message": "Either dataset_id or dataset is required"},
        )

    found = get_dataset_by_id(dataset_id)
    if found is None:
        raise HTTPException(
            status_code=404,
            detail={"error_code": "VALIDATION_ERROR", "message": f"Dataset '{dataset_id}' not found"},
        )
    return found


def _classify_outcome(solver_out: Dict[str, Any]) -> Dict[str, Any]:
    raw_status = str(solver_out.get("status") or "").upper()
    reason = str(solver_out.get("termination_reason") or "").upper()

    if reason == "VALIDATION_ERROR" or raw_status == "VALIDATION_ERROR":
        outcome_code = "VALIDATION_ERROR"
    elif raw_status == "INFEASIBLE" or reason == "INFEASIBLE":
        outcome_code = "INFEASIBLE"
    elif raw_status in ("TIMEOUT", "TIME_LIMIT") or reason in ("TIMEOUT", "TIME_LIMIT"):
        has_allocations = bool(solver_out.get("allocations"))
        outcome_code = "FEASIBLE" if has_allocations else "NO_SOLUTION_FOUND"
    elif raw_status == "NO_SOLUTION_FOUND" or reason == "NO_SOLUTION_FOUND":
        outcome_code = "NO_SOLUTION_FOUND"
    elif raw_status == "ERROR" or reason in ("EXECUTION_ERROR", "SOLVER_ERROR"):
        outcome_code = "SOLVER_ERROR"
    else:
        outcome_code = raw_status or "UNKNOWN"

    enriched = dict(solver_out)
    enriched["outcome_code"] = outcome_code
    return enriched


@app.get("/api/v1/health")
def health_check() -> Dict[str, str]:
    return {"status": "ok"}


@app.get("/api/v1/datasets")
def get_datasets() -> Dict[str, Any]:
    return {"datasets": list_datasets()}


@app.get("/api/v1/datasets/{dataset_id}")
def get_dataset_detail(dataset_id: str) -> Dict[str, Any]:
    dataset = get_dataset_by_id(dataset_id)
    if dataset is None:
        raise HTTPException(
            status_code=404,
            detail={"error_code": "VALIDATION_ERROR", "message": f"Dataset '{dataset_id}' not found"},
        )
    return dataset


@app.post("/api/v1/allocations/run")
def run_allocation(req: RunAllocationRequest) -> Dict[str, Any]:
    dataset = _resolve_dataset(req.dataset_id, req.dataset)
    algo = req.algorithm.upper()
    raw_result = optimize(
        dataset,
        algorithm=algo,
        time_limit=req.time_limit_seconds,
        time_limit_seconds=req.time_limit_seconds,
    )
    enriched = _classify_outcome(raw_result)
    run_id = str(uuid4())
    save_allocation_run(
        run_id=run_id,
        dataset_id=str(dataset.get("dataset_id")),
        algorithm=algo,
        solver_result=enriched,
    )
    return {"run_id": run_id, **enriched}


@app.post("/api/v1/allocations/compare")
def compare_allocations(req: CompareAllocationRequest) -> Dict[str, Any]:
    dataset = _resolve_dataset(req.dataset_id, req.dataset)
    ds_id = str(dataset.get("dataset_id"))

    baseline_raw = optimize(
        dataset,
        algorithm="BASELINE",
        time_limit=req.time_limit_seconds,
        time_limit_seconds=req.time_limit_seconds,
    )
    baseline_res = _classify_outcome(baseline_raw)
    baseline_run_id = str(uuid4())
    save_allocation_run(baseline_run_id, ds_id, "BASELINE", baseline_res)

    milp_raw = optimize(
        dataset,
        algorithm="MILP",
        time_limit=req.time_limit_seconds,
        time_limit_seconds=req.time_limit_seconds,
    )
    milp_res = _classify_outcome(milp_raw)
    milp_run_id = str(uuid4())
    save_allocation_run(milp_run_id, ds_id, "MILP", milp_res)

    return {
        "dataset_id": ds_id,
        "baseline": {"run_id": baseline_run_id, **baseline_res},
        "milp": {"run_id": milp_run_id, **milp_res},
    }
