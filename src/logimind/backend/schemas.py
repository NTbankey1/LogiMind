"""Typed contracts for LogiMind API payloads.

These TypedDicts document the shapes produced and consumed by the backend.
Request parsing and validation are performed explicitly in ``api.py`` and
``services.py`` (including the canonical TV2 dataset validator), so these
types are used for static reference rather than runtime enforcement.
"""

from typing import Any, Literal, TypedDict

Algorithm = Literal["BASELINE", "MILP"]
RunStatus = Literal["OPTIMAL", "FEASIBLE", "INFEASIBLE", "NO_SOLUTION_FOUND", "ERROR"]


class Allocation(TypedDict):
    order_id: str
    warehouse_id: str
    shipping_cost: float


class WarehouseUtilization(TypedDict):
    warehouse_id: str
    used_capacity_orders: int
    capacity_orders: int
    utilization_pct: float | None


class RunSummary(TypedDict):
    total_orders: int | None
    assigned_orders: int
    shipping_cost: float | None
    objective_value: float | None
    solve_time_seconds: float


class RunPayload(TypedDict):
    run_id: str
    dataset_id: str | None
    policy: str
    algorithm: Algorithm
    status: RunStatus
    termination_reason: str
    summary: RunSummary
    warehouse_utilization: list[WarehouseUtilization]
    allocations: list[Allocation]
    diagnostics: dict[str, Any]


class RunListItem(TypedDict):
    run_id: str
    dataset_id: str | None
    policy: str
    algorithm: Algorithm
    status: RunStatus
    termination_reason: str
    parameters: dict[str, Any]
    summary: RunSummary
    shipping_cost: float | None
    assigned_orders: int | None
    total_orders: int | None
    solve_time_seconds: float | None
    created_at: str
