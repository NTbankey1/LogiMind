"""Constraint diagnostics shared by dataset detail views and the UI."""

from __future__ import annotations

from typing import Any


def classify_dataset(dataset: dict[str, Any]) -> str:
    """Classify a dataset for UI badges without changing Policy A semantics."""
    raw_metadata = dataset.get("metadata")
    metadata = raw_metadata if isinstance(raw_metadata, dict) else {}
    scenario = str(metadata.get("scenario_type") or "")
    dataset_id = str(dataset.get("dataset_id") or "").lower()
    if scenario == "controlled_infeasible" or "infeasible" in dataset_id:
        return "INFEASIBLE"
    if metadata.get("source"):
        return "REAL_WORLD"
    if dataset_id.startswith("edge-"):
        return "EDGE_CASE"
    return "BENCHMARK"


def is_synthetic_dataset(dataset: dict[str, Any]) -> bool:
    raw_metadata = dataset.get("metadata")
    metadata = raw_metadata if isinstance(raw_metadata, dict) else {}
    if isinstance(metadata.get("is_synthetic"), bool):
        return bool(metadata["is_synthetic"])
    dataset_id = str(dataset.get("dataset_id") or "")
    if "generator" in metadata or "seed" in metadata:
        return True
    return dataset_id.startswith(("sample-", "edge-"))


def _evaluate_warehouses(order: dict[str, Any], warehouses: list[dict[str, Any]]) -> list[dict[str, Any]]:
    evaluations: list[dict[str, Any]] = []
    shipping_costs = order.get("shipping_costs") or {}
    items = order.get("items") or {}
    for warehouse in sorted(warehouses, key=lambda item: str(item.get("warehouse_id", ""))):
        warehouse_id = str(warehouse.get("warehouse_id", ""))
        has_route = warehouse_id in shipping_costs
        blockers: list[dict[str, Any]] = []
        if not has_route:
            blockers.append({
                "type": "NO_ROUTE",
                "message": f"Không có tuyến vận chuyển từ {warehouse_id} đến đơn {order.get('order_id')}",
            })
        capacity = warehouse.get("capacity_orders", 0)
        if capacity <= 0:
            blockers.append({
                "type": "ZERO_CAPACITY",
                "required": 1,
                "available": 0,
                "message": f"Kho {warehouse_id} có năng lực tối đa bằng 0 đơn",
            })
        inventory = warehouse.get("inventory") or {}
        for sku_id, required in items.items():
            available = inventory.get(sku_id, 0)
            if available < required:
                blockers.append({
                    "type": "INSUFFICIENT_STOCK",
                    "sku_id": sku_id,
                    "required": required,
                    "available": available,
                    "message": (
                        f"Tồn kho ban đầu {sku_id} tại {warehouse_id} không đủ "
                        f"(cần {required}, có {available})"
                    ),
                })
        evaluations.append({
            "warehouse_id": warehouse_id,
            "warehouse_name": warehouse.get("name", warehouse_id),
            "has_route": has_route,
            "shipping_cost": shipping_costs.get(warehouse_id) if has_route else None,
            "capacity_orders": capacity,
            "eligible": not blockers,
            "blockers": blockers,
        })
    return evaluations


def build_constraint_report(dataset: dict[str, Any], status: str | None = None) -> dict[str, Any]:
    """Build the per-order/per-SKU feasibility diagnostics required by the UI."""
    orders = list(dataset.get("orders") or [])
    warehouses = list(dataset.get("warehouses") or [])
    skus = list(dataset.get("skus") or [])
    total_orders = len(orders)
    total_warehouses = len(warehouses)
    total_skus = len(skus)
    total_capacity = sum(int(warehouse.get("capacity_orders", 0)) for warehouse in warehouses)
    capacity_balance = total_capacity - total_orders
    capacity_shortage = max(0, total_orders - total_capacity)

    sku_balance: list[dict[str, Any]] = []
    for sku in skus:
        sku_id = sku.get("sku_id")
        total_stock = sum(
            int((warehouse.get("inventory") or {}).get(sku_id, 0)) for warehouse in warehouses
        )
        total_demand = sum(int((order.get("items") or {}).get(sku_id, 0)) for order in orders)
        sku_balance.append({
            "sku_id": sku_id,
            "name": sku.get("name", sku_id),
            "total_stock": total_stock,
            "total_demand": total_demand,
            "balance": total_stock - total_demand,
            "shortage": max(0, total_demand - total_stock),
            "warehouses_with_stock": sum(
                1 for warehouse in warehouses if (warehouse.get("inventory") or {}).get(sku_id, 0) > 0
            ),
        })

    order_diagnostics: list[dict[str, Any]] = []
    for order in sorted(orders, key=lambda item: str(item.get("order_id", ""))):
        evaluations = _evaluate_warehouses(order, warehouses)
        eligible = [entry["warehouse_id"] for entry in evaluations if entry["eligible"]]
        items = order.get("items") or {}
        order_diagnostics.append({
            "order_id": order.get("order_id"),
            "sku_count": len(items),
            "total_units": sum(int(quantity) for quantity in items.values()),
            "route_warehouses": sorted((order.get("shipping_costs") or {}).keys()),
            "eligible_warehouses": eligible,
            "eligible_count": len(eligible),
            "warehouse_evaluations": evaluations,
        })

    orders_without_eligible = [
        entry["order_id"] for entry in order_diagnostics if entry["eligible_count"] == 0
    ]

    global_causes: list[dict[str, Any]] = []
    if capacity_shortage > 0:
        global_causes.append({
            "code": "GLOBAL_CAPACITY_SHORTAGE",
            "title": "Thiếu hụt tổng năng lực xử lý đơn",
            "detail": (
                f"Tổng số đơn hàng là {total_orders}, nhưng tổng năng lực của "
                f"{total_warehouses} kho chỉ đạt {total_capacity} đơn "
                f"(thiếu {capacity_shortage} slot xử lý)."
            ),
            "affected_ids": [warehouse.get("warehouse_id") for warehouse in warehouses],
        })

    sku_shortages = [entry for entry in sku_balance if entry["shortage"] > 0]
    if sku_shortages:
        global_causes.append({
            "code": "GLOBAL_SKU_SHORTAGE",
            "title": "Thiếu hụt tổng tồn kho theo SKU",
            "detail": "; ".join(
                f"{entry['sku_id']}: tổng nhu cầu {entry['total_demand']}, "
                f"tổng tồn kho {entry['total_stock']} (thiếu {entry['shortage']})"
                for entry in sku_shortages
            ),
            "affected_ids": [entry["sku_id"] for entry in sku_shortages],
        })

    if orders_without_eligible:
        global_causes.append({
            "code": "NO_ELIGIBLE_WAREHOUSE_FOR_ORDER",
            "title": "Tồn tại đơn hàng không có kho đủ điều kiện",
            "detail": (
                f"{len(orders_without_eligible)} đơn hàng không có bất kỳ kho nào thỏa đồng thời "
                "tuyến vận chuyển, năng lực > 0 và đủ tồn kho ban đầu: "
                + ", ".join(orders_without_eligible)
                + "."
            ),
            "affected_ids": orders_without_eligible,
        })

    if status == "INFEASIBLE" and not global_causes:
        global_causes.append({
            "code": "COMBINATORIAL_INFEASIBILITY",
            "title": "Ràng buộc tổ hợp không thỏa mãn đồng thời",
            "detail": (
                "Mỗi đơn hàng đều có ít nhất một kho đủ điều kiện riêng lẻ và tổng cung/năng lực "
                "không thiếu, nhưng solver MILP chứng minh không tồn tại tổ hợp gán đồng thời nào "
                "thỏa Policy A."
            ),
            "affected_ids": [order.get("order_id") for order in orders],
        })

    return {
        "total_orders": total_orders,
        "total_warehouses": total_warehouses,
        "total_skus": total_skus,
        "total_capacity": total_capacity,
        "capacity_balance": capacity_balance,
        "capacity_shortage": capacity_shortage,
        "sku_balance": sku_balance,
        "orders_without_eligible_warehouse": orders_without_eligible,
        "global_causes": global_causes,
        "order_diagnostics": order_diagnostics,
    }
