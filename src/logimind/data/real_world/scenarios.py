"""Build observed, derived, simulated, and controlled-infeasible Policy A datasets.

The source dataset (UCI Online Retail) contains observed orders and product
quantities but no warehouse, inventory, order-count capacity, or shipping-cost
matrix. These four scenarios keep those gaps explicit and label each field's
provenance in metadata instead of presenting assumptions as observations.
"""

from __future__ import annotations

import copy
import math
import random
from dataclasses import asdict
from typing import Any

from .transformer import (
    DOWNLOADED_AT,
    SOURCE_LICENSE,
    SOURCE_NAME,
    SOURCE_URL,
    TRANSFORMATION_VERSION,
    OrderRecord,
)

DERIVED_WAREHOUSE_COUNT = 4
SIMULATION_SEED = 20261222
SCENARIO_IDS = {
    "observed": "real_online_retail_observed",
    "derived": "real_online_retail_derived",
    "simulated": "real_online_retail_simulated",
    "infeasible": "real_online_retail_infeasible",
}


def _order_dict(order: OrderRecord | dict[str, Any]) -> dict[str, Any]:
    return asdict(order) if isinstance(order, OrderRecord) else order


def _sku_entries(sku_catalogue: dict[str, str]) -> list[dict[str, str]]:
    return [
        {"sku_id": sku_id, "name": name}
        for sku_id, name in sorted(sku_catalogue.items())
    ]


def _ensure_unique_orders(orders: list[dict[str, Any]]) -> None:
    ids = [order["order_id"] for order in orders]
    if len(ids) != len(set(ids)):
        raise ValueError("Duplicate order_id values are not allowed")


def _metadata(
    *,
    scenario_type: str,
    orders: list[dict[str, Any]],
    is_synthetic: bool,
    is_derived: bool,
    assumptions: list[str],
    limitations: list[str],
    field_provenance: dict[str, list[str]],
    subset_rule: str,
    seed: int | None = None,
    inventory_snapshot_at: str | None = None,
) -> dict[str, Any]:
    period_start = min(order["order_datetime"] for order in orders)[:10]
    period_end = max(order["order_datetime"] for order in orders)[:10]
    metadata: dict[str, Any] = {
        "generator": "logimind.data.real_world.pipeline",
        "source": SOURCE_NAME,
        "source_url": SOURCE_URL,
        "source_license": SOURCE_LICENSE,
        "downloaded_at": DOWNLOADED_AT,
        "data_period": f"{period_start}/{period_end}",
        "is_synthetic": is_synthetic,
        "is_derived": is_derived,
        "transformation_version": TRANSFORMATION_VERSION,
        "inventory_snapshot_at": inventory_snapshot_at,
        "currency": "GBP",
        "unit_system": "integer product units for order items; order count for warehouse capacity",
        "scenario_type": scenario_type,
        "assumptions": assumptions,
        "limitations": limitations,
        "field_provenance": field_provenance,
        "subset_rule": subset_rule,
    }
    if seed is not None:
        metadata["seed"] = seed
    return metadata


def _base_limitations() -> list[str]:
    return [
        ("UCI Online Retail is a single UK-based online retailer's transaction log, not a "
        "multi-warehouse fulfillment dataset."),
        ("The source contains no warehouse identifiers, locations, inventory snapshots, "
        "warehouse capacity, freight cost, delivery promise, returns status, package weight, "
        "or package dimensions."),
        ("Invoice numbers are treated as observed orders; cancellation invoices and "
        "non-product stock codes are excluded during cleaning."),
        "CustomerID is not exported; all output records are aggregated at invoice/order level.",
    ]


def build_observed_dataset(
    orders: list[OrderRecord | dict[str, Any]],
    sku_catalogue: dict[str, str],
    subset_rule: str,
) -> dict[str, Any]:
    """Scenario A: observed order/SKU facts plus minimal structural completion."""
    order_dicts = sorted((_order_dict(order) for order in orders), key=lambda item: item["order_id"])
    _ensure_unique_orders(order_dicts)
    totals: dict[str, int] = {sku_id: 0 for sku_id in sku_catalogue}
    for order in order_dicts:
        for sku_id, quantity in order["items"].items():
            totals[sku_id] += quantity
    origin = "ORIGIN-UK"
    dataset = {
        "schema_version": "1.0",
        "dataset_id": SCENARIO_IDS["observed"],
        "name": "UCI Online Retail observed order subset (single-origin structural completion)",
        "description": (
            "Observed invoices, product SKUs, and quantities from UCI Online Retail "
            "(November 2011 subset). Warehouse, inventory, capacity, and shipping cost are "
            "structural placeholders because the source does not observe them."
        ),
        "policy": "A",
        "metadata": _metadata(
            scenario_type="observed_data_subset",
            orders=order_dicts,
            is_synthetic=False,
            is_derived=False,
            assumptions=[
                ("A single structural dispatch origin ORIGIN-UK is used because the source "
                "describes one UK-based online retailer and provides no facility IDs."),
                ("orders[].shipping_costs uses 0.0 as a placeholder because no freight cost exists "
                "in the source; it is not evidence of free shipping."),
                ("Warehouse capacity equals the observed order count and inventory equals observed "
                "aggregate SKU demand solely to satisfy the canonical schema for the observed set."),
            ],
            limitations=_base_limitations() + [
                ("Scenario A has only one route per order, so it cannot demonstrate a real "
                "multi-warehouse allocation decision or cost comparison."),
            ],
            field_provenance={
                "observed": [
                    "skus[].sku_id",
                    "skus[].name",
                    "orders[].order_id",
                    "orders[].items",
                ],
                "derived": [
                    "warehouses[].capacity_orders",
                    "warehouses[].inventory",
                ],
                "simulated": [],
                "assumed": [
                    "warehouses[].warehouse_id",
                    "warehouses[].name",
                    "orders[].shipping_costs",
                ],
            },
            subset_rule=subset_rule,
            inventory_snapshot_at=None,
        ),
        "skus": _sku_entries(sku_catalogue),
        "warehouses": [{
            "warehouse_id": origin,
            "name": "Single UK dispatch origin (structural placeholder)",
            "capacity_orders": len(order_dicts),
            "inventory": totals,
        }],
        "orders": [
            {
                "order_id": order["order_id"],
                "items": dict(sorted(order["items"].items())),
                "shipping_costs": {origin: 0.0},
            }
            for order in order_dicts
        ],
    }
    return dataset


def _derived_cost(
    order: dict[str, Any],
    warehouse_index: int,
    cost_rate: float,
) -> float:
    order_noise_seed = sum(ord(char) for char in order["order_id"])
    route_noise = ((order_noise_seed + 17 * warehouse_index) % 11) * 0.35
    cost = (
        cost_rate * float(order["merchandise_value_gbp"]) * (1.0 + 0.15 * warehouse_index)
        + 0.50 * int(order["total_quantity"])
        + route_noise
    )
    return round(max(1.0, cost), 2)


def build_derived_dataset(
    orders: list[OrderRecord | dict[str, Any]],
    sku_catalogue: dict[str, str],
    subset_rule: str,
    *,
    dataset_id: str = SCENARIO_IDS["derived"],
    dataset_name: str = "UCI Online Retail derived multi-warehouse scenario",
    cost_rate: float = 0.05,
    inventory_buffer_pct: float = 0.10,
    capacity_buffer_pct: float = 0.10,
    num_warehouses: int = DERIVED_WAREHOUSE_COUNT,
) -> dict[str, Any]:
    """Scenario B: deterministic derived facilities, costs, stock, and capacity."""
    if num_warehouses < 1:
        raise ValueError("num_warehouses must be >= 1")
    order_dicts = sorted((_order_dict(order) for order in orders), key=lambda item: item["order_id"])
    _ensure_unique_orders(order_dicts)
    warehouse_ids = [f"DERIVED-WH-{index + 1}" for index in range(num_warehouses)]
    assigned_orders: dict[str, list[dict[str, Any]]] = {wid: [] for wid in warehouse_ids}
    for index, order in enumerate(order_dicts):
        assigned_orders[warehouse_ids[index % num_warehouses]].append(order)

    warehouses: list[dict[str, Any]] = []
    for index, warehouse_id in enumerate(warehouse_ids):
        assigned = assigned_orders[warehouse_id]
        required = {sku_id: 0 for sku_id in sku_catalogue}
        for order in assigned:
            for sku_id, quantity in order["items"].items():
                required[sku_id] += quantity
        inventory: dict[str, int] = {}
        for sku_id, stock in required.items():
            buffer = math.ceil(stock * inventory_buffer_pct) if stock > 0 else 0
            inventory[sku_id] = stock + buffer
        count = len(assigned)
        capacity_buffer = math.ceil(count * capacity_buffer_pct) if count > 0 else 0
        warehouses.append({
            "warehouse_id": warehouse_id,
            "name": f"Derived virtual warehouse {index + 1} (not a real facility)",
            "capacity_orders": count + capacity_buffer,
            "inventory": inventory,
        })

    canonical_orders = []
    for order in order_dicts:
        shipping_costs = {
            warehouse_id: _derived_cost(order, index, cost_rate)
            for index, warehouse_id in enumerate(warehouse_ids)
        }
        canonical_orders.append({
            "order_id": order["order_id"],
            "items": dict(sorted(order["items"].items())),
            "shipping_costs": shipping_costs,
        })

    return {
        "schema_version": "1.0",
        "dataset_id": dataset_id,
        "name": dataset_name,
        "description": (
            "Observed UCI Online Retail orders/SKUs combined with deterministic derived virtual "
            f"warehouses ({num_warehouses}), round-robin derived stock/capacity, and a derived "
            "merchandise-value-based shipping-cost proxy. Not observed logistics data."
        ),
        "policy": "A",
        "metadata": _metadata(
            scenario_type="derived_data",
            orders=order_dicts,
            is_synthetic=False,
            is_derived=True,
            assumptions=[
                (f"{num_warehouses} virtual warehouses are derived deterministically; they are not "
                "observed sellers or facilities."),
                ("Orders are assigned round-robin by sorted order_id to derive minimum required "
                f"stock and capacity, then buffered by {inventory_buffer_pct:.0%} inventory and "
                f"{capacity_buffer_pct:.0%} capacity (ceiling)."),
                ("Shipping cost is a deterministic formula, not observed freight: "
                f"max(1.0, {cost_rate} * observed_order_merchandise_value_gbp * "
                "(1 + 0.15 * warehouse_index) + 0.50 * observed_order_total_quantity + "
                "((sum(character ordinals of order_id) + 17 * warehouse_index) mod 11) * 0.35)."),
                "No route is omitted; every order can be served by every virtual warehouse.",
            ],
            limitations=_base_limitations() + [
                ("Shipping costs are derived proxies in GBP and must not be interpreted as actual "
                "carrier or Olist-style freight values."),
                ("The warehouses have no geographic locations, so the cost formula does not model "
                "distance."),
            ],
            field_provenance={
                "observed": [
                    "skus[].sku_id",
                    "skus[].name",
                    "orders[].order_id",
                    "orders[].items",
                ],
                "derived": [
                    "warehouses[]",
                    "warehouses[].inventory",
                    "warehouses[].capacity_orders",
                    "orders[].shipping_costs",
                ],
                "simulated": [],
                "assumed": [],
            },
            subset_rule=subset_rule,
            inventory_snapshot_at=None,
        ),
        "skus": _sku_entries(sku_catalogue),
        "warehouses": warehouses,
        "orders": canonical_orders,
    }


def build_simulated_dataset(
    orders: list[OrderRecord | dict[str, Any]],
    sku_catalogue: dict[str, str],
    subset_rule: str,
    *,
    seed: int = SIMULATION_SEED,
    num_warehouses: int = DERIVED_WAREHOUSE_COUNT,
) -> dict[str, Any]:
    """Scenario C: seeded operational simulation of missing logistics fields."""
    if num_warehouses < 1:
        raise ValueError("num_warehouses must be >= 1")
    order_dicts = sorted((_order_dict(order) for order in orders), key=lambda item: item["order_id"])
    _ensure_unique_orders(order_dicts)
    rng = random.Random(seed)
    warehouse_ids = [f"SIM-WH-{index + 1}" for index in range(num_warehouses)]

    assignment: dict[str, str] = {}
    assigned_orders: dict[str, list[dict[str, Any]]] = {wid: [] for wid in warehouse_ids}
    for order in order_dicts:
        warehouse_id = rng.choice(warehouse_ids)
        assignment[order["order_id"]] = warehouse_id
        assigned_orders[warehouse_id].append(order)

    max_capacity_buffer = max(1, len(order_dicts) // 20)
    warehouses: list[dict[str, Any]] = []
    for warehouse_id in warehouse_ids:
        assigned = assigned_orders[warehouse_id]
        required = {sku_id: 0 for sku_id in sku_catalogue}
        for order in assigned:
            for sku_id, quantity in order["items"].items():
                required[sku_id] += quantity
        inventory = {
            sku_id: stock + (rng.randint(0, 5) if stock > 0 else 0)
            for sku_id, stock in required.items()
        }
        capacity = len(assigned) + rng.randint(0, max_capacity_buffer)
        warehouses.append({
            "warehouse_id": warehouse_id,
            "name": f"Simulated virtual warehouse {warehouse_id} (not a real facility)",
            "capacity_orders": capacity,
            "inventory": inventory,
        })

    canonical_orders = []
    for order in order_dicts:
        shipping_costs: dict[str, float] = {}
        guaranteed_route = assignment[order["order_id"]]
        for index, warehouse_id in enumerate(warehouse_ids):
            if warehouse_id != guaranteed_route and rng.random() >= 0.90:
                continue
            simulated = (
                0.04 * float(order["merchandise_value_gbp"]) * (1.0 + 0.12 * index)
                + 0.45 * int(order["total_quantity"])
                + rng.uniform(0.0, 5.0)
            )
            shipping_costs[warehouse_id] = round(max(1.0, simulated), 2)
        canonical_orders.append({
            "order_id": order["order_id"],
            "items": dict(sorted(order["items"].items())),
            "shipping_costs": shipping_costs,
        })

    return {
        "schema_version": "1.0",
        "dataset_id": SCENARIO_IDS["simulated"],
        "name": "UCI Online Retail simulated operational scenario (seeded)",
        "description": (
            "Observed UCI Online Retail orders/SKUs with seeded simulated warehouse assignment, "
            "inventory, capacity, route availability, and shipping costs to exercise Policy A "
            "under missing operational fields. All logistics fields are simulated."
        ),
        "policy": "A",
        "metadata": _metadata(
            scenario_type="operational_simulation",
            orders=order_dicts,
            is_synthetic=True,
            is_derived=True,
            seed=seed,
            assumptions=[
                (f"{num_warehouses} virtual warehouses and a hidden feasible assignment are "
                f"simulated with Python random.Random({seed})."),
                (f"Capacity = hidden assigned order count + uniform integer 0..{max_capacity_buffer}; "
                "inventory = hidden assigned SKU demand + uniform integer 0..5 when positive."),
                ("Shipping cost = max(1.0, 0.04 * observed merchandise value * (1 + 0.12 * "
                "warehouse_index) + 0.45 * total quantity + uniform(0, 5)) GBP; non-hidden routes "
                "are omitted with probability 10%."),
                ("The hidden assignment guarantees a complete feasible allocation exists under "
                "these simulated resources."),
            ],
            limitations=_base_limitations() + [
                ("All facility, inventory, capacity, and route fields are simulated assumptions; "
                "this scenario tests solver behavior, not real-world logistics performance."),
                "Randomly simulated costs and capacities do not represent any real company.",
            ],
            field_provenance={
                "observed": [
                    "skus[].sku_id",
                    "skus[].name",
                    "orders[].order_id",
                    "orders[].items",
                ],
                "derived": [],
                "simulated": [
                    "warehouses[]",
                    "warehouses[].inventory",
                    "warehouses[].capacity_orders",
                    "orders[].shipping_costs",
                ],
                "assumed": [],
            },
            subset_rule=subset_rule,
            inventory_snapshot_at=None,
        ),
        "skus": _sku_entries(sku_catalogue),
        "warehouses": warehouses,
        "orders": canonical_orders,
    }


def build_infeasible_dataset(
    orders: list[OrderRecord | dict[str, Any]],
    sku_catalogue: dict[str, str],
    subset_rule: str,
    *,
    max_orders: int = 12,
) -> dict[str, Any]:
    """Scenario D: controlled infeasibility caused by total capacity = n - 1."""
    all_orders = sorted((_order_dict(order) for order in orders), key=lambda item: item["order_id"])
    selected = all_orders[:max_orders]
    if len(selected) < 2:
        raise ValueError("At least two observed orders are required")
    _ensure_unique_orders(selected)
    totals: dict[str, int] = {sku_id: 0 for sku_id in sku_catalogue}
    for order in selected:
        for sku_id, quantity in order["items"].items():
            totals[sku_id] += quantity
    warehouse_ids = ["INFEASIBLE-WH-1", "INFEASIBLE-WH-2"]
    total_capacity = len(selected) - 1
    first_capacity = total_capacity // 2
    capacities = [first_capacity, total_capacity - first_capacity]
    warehouses = [
        {
            "warehouse_id": warehouse_id,
            "name": f"Virtual warehouse {warehouse_id} (controlled infeasibility)",
            "capacity_orders": capacities[index],
            "inventory": copy.deepcopy(totals),
        }
        for index, warehouse_id in enumerate(warehouse_ids)
    ]
    canonical_orders = []
    for order in selected:
        shipping_costs = {
            warehouse_id: _derived_cost(order, index, 0.05)
            for index, warehouse_id in enumerate(warehouse_ids)
        }
        canonical_orders.append({
            "order_id": order["order_id"],
            "items": dict(sorted(order["items"].items())),
            "shipping_costs": shipping_costs,
        })
    return {
        "schema_version": "1.0",
        "dataset_id": SCENARIO_IDS["infeasible"],
        "name": "UCI Online Retail controlled infeasible scenario",
        "description": (
            "Observed UCI Online Retail order subset with two virtual warehouses whose total "
            "order capacity is deliberately one less than the number of orders. Infeasible "
            "under Policy A by construction."
        ),
        "policy": "A",
        "metadata": _metadata(
            scenario_type="controlled_infeasible",
            orders=selected,
            is_synthetic=True,
            is_derived=True,
            assumptions=[
                ("Two virtual warehouses have total capacity equal to selected_order_count - 1, "
                "proving Policy A infeasibility regardless of inventory or shipping cost."),
                ("Inventory is derived as total observed demand in each warehouse (not observed), "
                "so capacity is the controlled binding shortage."),
                ("Shipping costs use the same deterministic derived formula as Scenario B with two "
                "virtual warehouses."),
            ],
            limitations=_base_limitations() + [
                ("Infeasibility is intentionally constructed for status testing and is not an "
                "observed stockout or capacity incident."),
            ],
            field_provenance={
                "observed": [
                    "skus[].sku_id",
                    "skus[].name",
                    "orders[].order_id",
                    "orders[].items",
                ],
                "derived": [
                    "warehouses[]",
                    "warehouses[].inventory",
                    "warehouses[].capacity_orders",
                    "orders[].shipping_costs",
                ],
                "simulated": [],
                "assumed": [],
            },
            subset_rule=subset_rule,
            inventory_snapshot_at=None,
        ),
        "skus": _sku_entries(sku_catalogue),
        "warehouses": warehouses,
        "orders": canonical_orders,
    }


def build_all_scenarios(
    orders: list[OrderRecord | dict[str, Any]],
    sku_catalogue: dict[str, str],
    subset_rule: str,
) -> list[dict[str, Any]]:
    return [
        build_observed_dataset(orders, sku_catalogue, subset_rule),
        build_derived_dataset(orders, sku_catalogue, subset_rule),
        build_simulated_dataset(orders, sku_catalogue, subset_rule),
        build_infeasible_dataset(orders, sku_catalogue, subset_rule),
    ]
