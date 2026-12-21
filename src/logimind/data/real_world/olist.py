"""Olist Brazilian E-Commerce acquisition, cleaning, and Policy A scenarios.

Olist is a marketplace dataset, not a warehouse dataset. Sellers are treated
only as explicitly labeled fulfillment-node proxies; multi-seller orders are
excluded from the Policy A allocation subset because Policy A forbids splitting
an order across facilities.
"""

from __future__ import annotations

import copy
import csv
import hashlib
import math
import random
import statistics
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

OLIST_SOURCE_NAME = "Brazilian E-Commerce Public Dataset by Olist"
OLIST_SOURCE_URL = "https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce"
OLIST_MIRROR_URL = "https://huggingface.co/datasets/aviahYadler/Olist_Ecommerce_Dataset"
OLIST_LICENSE = (
    "CC BY-NC-SA 4.0 (Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International)"
)
OLIST_ATTRIBUTION = (
    "Brazilian E-Commerce Public Dataset by Olist (Kaggle: olistbr/brazilian-ecommerce), "
    "CC BY-NC-SA 4.0. Acquired via the Hugging Face mirror "
    "aviahYadler/Olist_Ecommerce_Dataset; file hashes recorded in manifest."
)
OLIST_DOWNLOADED_AT = "2026-12-22"
OLIST_TRANSFORMATION_VERSION = "1.0.0"
OLIST_SIMULATION_SEED = 20261223

OLIST_FILES = {
    "olist_orders_dataset.csv": {
        "sha256": "8df58ef3d2d7e9944010f7beecd9b75367f5588ec6e3c91cec19ae3345ef9ecf",
        "size_bytes": 17654914,
    },
    "olist_order_items_dataset.csv": {
        "sha256": "0bc4d068c4fe38cbb01bd90e8746e3c613fe7b4baef75fab7b0e329701c3e279",
        "size_bytes": 15438671,
    },
    "olist_products_dataset.csv": {
        "sha256": "3e6569628a17fbc75fd206ee357b59e20364b9afa90f5b6cd5b4d624c58aa9cc",
        "size_bytes": 2379446,
    },
    "olist_sellers_dataset.csv": {
        "sha256": "1f643d2b950373b85735e7794b20986f528d7a000432e7c6f9bcbb44d0846a0e",
        "size_bytes": 174703,
    },
    "olist_customers_dataset.csv": {
        "sha256": "983a422239e1712ded753b3bf9ecf47dc73f144d306029dcfa99e70a226883d2",
        "size_bytes": 9033957,
    },
    "product_category_name_translation.csv": {
        "sha256": "a81f0d1f27b27e7293f761bc79e3ce8f348ee39c4b3ed3e49bde38f478586278",
        "size_bytes": 2613,
    },
}

# Top qualifying single-seller delivered-2017 sellers in four distinct states.
TARGET_SELLERS = (
    "cc419e0650a3c5ba77189a1882b7556a",  # SP, santo andre
    "46dc3b2cc0980fb8ec44634e21d2718e",  # RJ, rio de janeiro
    "a1043bafd471dff536d0c462352beb48",  # MG, ilicinea
    "87142160b41353c4e5fca2360caf6f92",  # RS, porto alegre
)
TARGET_SELLER_ORDER_QUOTA = 30
TARGET_TOP_SKUS = 100
OLIST_WINDOW_START = "2017-01-01"
OLIST_WINDOW_END = "2018-01-01"
OLIST_SCENARIO_IDS = {
    "observed": "real_olist_observed",
    "derived": "real_olist_derived",
    "simulated": "real_olist_simulated",
    "infeasible": "real_olist_infeasible",
}


@dataclass
class OlistTransformationResult:
    orders: list[dict[str, Any]]
    sku_catalogue: dict[str, str]
    seller_catalogue: dict[str, dict[str, str]]
    quality_stats: dict[str, Any] = field(default_factory=dict)
    freight_model: dict[str, Any] = field(default_factory=dict)


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _read_csv(path: Path) -> tuple[list[str], list[dict[str, str]]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        assert reader.fieldnames is not None
        headers = list(reader.fieldnames)
        rows = list(reader)
    return headers, rows


def _missing_counts(rows: list[dict[str, str]], headers: list[str]) -> dict[str, int]:
    counts = {header: 0 for header in headers}
    for row in rows:
        for header in headers:
            value = row.get(header)
            if value is None or str(value).strip() == "":
                counts[header] += 1
    return counts


def _parse_float(value: str | None) -> float | None:
    if value is None or str(value).strip() == "":
        return None
    try:
        parsed = float(value)
    except ValueError:
        return None
    return parsed if math.isfinite(parsed) else None


def _parse_int(value: str | None) -> int | None:
    if value is None or str(value).strip() == "":
        return None
    try:
        parsed = float(value)
    except ValueError:
        return None
    if not math.isfinite(parsed) or not parsed.is_integer():
        return None
    return int(parsed)


def _delivery_days(start: str, end: str) -> float | None:
    if not start or not end:
        return None
    try:
        from datetime import datetime

        start_dt = datetime.fromisoformat(start)
        end_dt = datetime.fromisoformat(end)
    except ValueError:
        return None
    return round((end_dt - start_dt).total_seconds() / 86400.0, 2)


def verify_olist_raw_integrity(raw_dir: Path, *, check_hashes: bool = True) -> dict[str, Any]:
    entries: dict[str, Any] = {}
    for filename, expected in OLIST_FILES.items():
        path = raw_dir / filename
        if not path.is_file():
            raise FileNotFoundError(
                f"Missing Olist raw file: {path}. Download from {OLIST_MIRROR_URL} or "
                f"{OLIST_SOURCE_URL} into {raw_dir}."
            )
        digest = file_sha256(path)
        if check_hashes and digest != expected["sha256"]:
            raise ValueError(
                f"Olist raw file hash mismatch for {filename}: expected {expected['sha256']}, "
                f"got {digest}"
            )
        entries[filename] = {
            "filename": filename,
            "path": f"data/raw/olist_brazilian_ecommerce/{filename}",
            "sha256": digest,
            "size_bytes": path.stat().st_size,
        }
    return entries


def _seller_key(seller_id: str) -> str:
    return f"OL-SELLER-{seller_id}"


def _sku_key(product_id: str) -> str:
    return f"OL-SKU-{product_id}"


def _order_key(order_id: str) -> str:
    return f"OL-{order_id}"


def transform_olist(raw_dir: Path) -> OlistTransformationResult:
    """Load, profile, clean, and select a deterministic single-seller subset."""
    files = verify_olist_raw_integrity(raw_dir)

    headers: dict[str, list[str]] = {}
    rows: dict[str, list[dict[str, str]]] = {}
    missing: dict[str, dict[str, int]] = {}
    for filename in OLIST_FILES:
        names, data = _read_csv(raw_dir / filename)
        headers[filename] = names
        rows[filename] = data
        missing[filename] = _missing_counts(data, names)

    orders = {row["order_id"]: row for row in rows["olist_orders_dataset.csv"]}
    products = {row["product_id"]: row for row in rows["olist_products_dataset.csv"]}
    sellers = {row["seller_id"]: row for row in rows["olist_sellers_dataset.csv"]}
    customers = {row["customer_id"]: row for row in rows["olist_customers_dataset.csv"]}
    translations = {
        row["product_category_name"]: row["product_category_name_english"]
        for row in rows["product_category_name_translation.csv"]
    }

    status_counts = Counter(row["order_status"] for row in rows["olist_orders_dataset.csv"])
    purchase_dates = [
        row["order_purchase_timestamp"]
        for row in rows["olist_orders_dataset.csv"]
        if row.get("order_purchase_timestamp")
    ]

    item_rejections: Counter[str] = Counter()
    valid_items_by_order: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for period_result in rows["olist_order_items_dataset.csv"]:
        order_id = period_result.get("order_id", "")
        seller_id = period_result.get("seller_id", "")
        product_id = period_result.get("product_id", "")
        if order_id not in orders:
            item_rejections["unknown_order"] += 1
            continue
        if seller_id not in sellers:
            item_rejections["unknown_seller"] += 1
            continue
        if product_id not in products:
            item_rejections["unknown_product"] += 1
            continue
        price = _parse_float(period_result.get("price"))
        freight = _parse_float(period_result.get("freight_value"))
        if price is None or freight is None:
            item_rejections["invalid_numeric"] += 1
            continue
        if price <= 0:
            item_rejections["non_positive_price"] += 1
            continue
        if freight < 0:
            item_rejections["negative_freight"] += 1
            continue
        valid_items_by_order[order_id].append({
            "product_id": product_id,
            "seller_id": seller_id,
            "price": price,
            "freight": freight,
            "weight_g": _parse_int(products[product_id].get("product_weight_g")),
        })

    multi_seller_orders = 0
    single_seller_orders = 0
    for order_id in orders:
        items = valid_items_by_order.get(order_id)
        if not items:
            continue
        seller_ids = {item["seller_id"] for item in items}
        if len(seller_ids) > 1:
            multi_seller_orders += 1
        else:
            single_seller_orders += 1

    pair_freights: dict[tuple[str, str], list[float]] = defaultdict(list)
    customer_state_freights: dict[str, list[float]] = defaultdict(list)
    candidate_orders: dict[str, dict[str, Any]] = {}
    target_sellers_set = set(TARGET_SELLERS)

    for order_id, items in valid_items_by_order.items():
        order = orders.get(order_id)
        if order is None or order.get("order_status") != "delivered":
            continue
        purchase = order.get("order_purchase_timestamp", "")
        if not purchase or not (OLIST_WINDOW_START <= purchase[:10] < OLIST_WINDOW_END):
            continue
        seller_ids = {item["seller_id"] for item in items}
        if len(seller_ids) != 1:
            continue
        seller_id = next(iter(seller_ids))
        customer = customers.get(order.get("customer_id", ""))
        seller = sellers.get(seller_id)
        if customer is None or seller is None:
            continue
        seller_state = seller.get("seller_state", "")
        customer_state = customer.get("customer_state", "")
        if not seller_state or not customer_state:
            continue
        freight = sum(item["freight"] for item in items)
        pair_freights[(seller_state, customer_state)].append(freight)
        customer_state_freights[customer_state].append(freight)

        distinct_products = {item["product_id"] for item in items}
        if seller_id not in target_sellers_set:
            continue
        if len(items) > 3 or len(distinct_products) > 3:
            continue
        candidate_orders[order_id] = {
            "order": order,
            "items": items,
            "seller_id": seller_id,
            "seller_state": seller_state,
            "customer_state": customer_state,
            "freight": freight,
            "purchase": purchase,
        }

    product_popularity: Counter[str] = Counter()
    for candidate in candidate_orders.values():
        for product_id in {item["product_id"] for item in candidate["items"]}:
            product_popularity[product_id] += 1
    top_products = {
        product_id
        for product_id, _ in sorted(
            product_popularity.items(), key=lambda item: (-item[1], item[0])
        )[:TARGET_TOP_SKUS]
    }
    eligible = [
        candidate
        for candidate in candidate_orders.values()
        if {item["product_id"] for item in candidate["items"]}.issubset(top_products)
    ]

    by_seller: dict[str, list[dict[str, Any]]] = {seller: [] for seller in TARGET_SELLERS}
    for candidate in eligible:
        by_seller[candidate["seller_id"]].append(candidate)
    selected_candidates: list[dict[str, Any]] = []
    for seller_id in TARGET_SELLERS:
        candidates = sorted(
            by_seller[seller_id],
            key=lambda item: (item["purchase"], item["order"]["order_id"]),
        )
        selected_candidates.extend(candidates[:TARGET_SELLER_ORDER_QUOTA])
    selected_candidates.sort(key=lambda item: item["order"]["order_id"])

    selected_products = sorted({
        item["product_id"]
        for candidate in selected_candidates
        for item in candidate["items"]
    })
    sku_catalogue: dict[str, str] = {}
    for product_id in selected_products:
        product = products[product_id]
        category = product.get("product_category_name") or ""
        category_name = translations.get(category, category or "unknown")
        sku_catalogue[_sku_key(product_id)] = (
            f"Olist {category_name} [{product_id}]"
        )

    seller_catalogue: dict[str, dict[str, str]] = {}
    for seller_id in sorted({candidate["seller_id"] for candidate in selected_candidates}):
        seller = sellers[seller_id]
        seller_catalogue[_seller_key(seller_id)] = {
            "source_seller_id": seller_id,
            "city": seller.get("seller_city", ""),
            "state": seller.get("seller_state", ""),
        }

    selected_orders: list[dict[str, Any]] = []
    for candidate in selected_candidates:
        order = candidate["order"]
        items = candidate["items"]
        item_counts: Counter[str] = Counter()
        weight_total = 0
        weight_missing = False
        for item in items:
            product_id = item["product_id"]
            item_counts[_sku_key(product_id)] += 1
            if item["weight_g"] is None:
                weight_missing = True
            else:
                weight_total += int(item["weight_g"])
        purchase = order.get("order_purchase_timestamp", "")
        delivered_customer = order.get("order_delivered_customer_date", "")
        estimated = order.get("order_estimated_delivery_date", "")
        selected_orders.append({
            "order_id": _order_key(order["order_id"]),
            "source_order_id": order["order_id"],
            "seller_id": _seller_key(candidate["seller_id"]),
            "source_seller_id": candidate["seller_id"],
            "seller_state": candidate["seller_state"],
            "customer_state": candidate["customer_state"],
            "items": dict(sorted(item_counts.items())),
            "order_datetime": purchase,
            "freight_brl": round(candidate["freight"], 2),
            "merchandise_value_brl": round(sum(item["price"] for item in items), 2),
            "total_weight_g": None if weight_missing else weight_total,
            "sku_count": len(item_counts),
            "item_count": len(items),
            "delivery_days_actual": _delivery_days(purchase, delivered_customer),
            "delivery_days_estimated": _delivery_days(purchase, estimated),
            "delivered_late": (
                bool(delivered_customer and estimated and delivered_customer > estimated)
                if delivered_customer and estimated
                else None
            ),
        })

    pair_average = {
        f"{seller_state}->{customer_state}": {
            "mean_freight_brl": round(statistics.mean(values), 4),
            "orders": len(values),
        }
        for (seller_state, customer_state), values in sorted(pair_freights.items())
    }
    customer_state_average = {
        state: {
            "mean_freight_brl": round(statistics.mean(values), 4),
            "orders": len(values),
        }
        for state, values in sorted(customer_state_freights.items())
    }
    all_freights = [value for values in pair_freights.values() for value in values]
    freight_model = {
        "state_pair_average": pair_average,
        "customer_state_average": customer_state_average,
        "global_mean_freight_brl": round(statistics.mean(all_freights), 4) if all_freights else 0.0,
        "pair_observations": sum(len(values) for values in pair_freights.values()),
    }

    weights = [
        order["total_weight_g"]
        for order in selected_orders
        if order["total_weight_g"] is not None and order["total_weight_g"] > 0
    ]
    mean_weight_g = statistics.mean(weights) if weights else 1.0
    actual_days = [
        order["delivery_days_actual"]
        for order in selected_orders
        if order["delivery_days_actual"] is not None
    ]
    estimated_days = [
        order["delivery_days_estimated"]
        for order in selected_orders
        if order["delivery_days_estimated"] is not None
    ]
    freight_values = [order["freight_brl"] for order in selected_orders]

    stats = {
        "source_files": files,
        "headers": headers,
        "raw_row_counts": {filename: len(data) for filename, data in rows.items()},
        "missing_values": missing,
        "order_status_counts": dict(sorted(status_counts.items())),
        "purchase_timestamp_min": min(purchase_dates) if purchase_dates else None,
        "purchase_timestamp_max": max(purchase_dates) if purchase_dates else None,
        "unique_orders": len(orders),
        "unique_products": len(products),
        "unique_sellers": len(sellers),
        "unique_customers": len(customers),
        "orders_with_valid_items": len(valid_items_by_order),
        "single_seller_orders": single_seller_orders,
        "multi_seller_orders": multi_seller_orders,
        "multi_seller_pct": round(
            100.0 * multi_seller_orders / (single_seller_orders + multi_seller_orders), 4
        ) if (single_seller_orders + multi_seller_orders) else 0.0,
        "item_rejections": dict(item_rejections),
        "subset_rule": (
            f"Delivered single-seller orders purchased in {OLIST_WINDOW_START}..{OLIST_WINDOW_END}, "
            f"<=3 order-item rows and <=3 distinct products, sellers in four states "
            f"(SP/RJ/MG/RS), products restricted to top {TARGET_TOP_SKUS} by candidate-order "
            f"frequency, first {TARGET_SELLER_ORDER_QUOTA} orders per seller sorted by purchase "
            "timestamp then order_id."
        ),
        "candidate_orders_after_filters": len(candidate_orders),
        "eligible_orders_with_top_skus": len(eligible),
        "selected_orders": len(selected_orders),
        "selected_skus": len(sku_catalogue),
        "selected_sellers": len(seller_catalogue),
        "selected_item_rows": sum(order["item_count"] for order in selected_orders),
        "selected_units": sum(sum(order["items"].values()) for order in selected_orders),
        "selected_freight_brl_total": round(sum(freight_values), 2),
        "selected_freight_brl_min": round(min(freight_values), 2) if freight_values else None,
        "selected_freight_brl_median": round(statistics.median(freight_values), 2)
        if freight_values else None,
        "selected_freight_brl_max": round(max(freight_values), 2) if freight_values else None,
        "selected_merchandise_brl_total": round(
            sum(order["merchandise_value_brl"] for order in selected_orders), 2
        ),
        "selected_weight_g_total": sum(weights),
        "selected_weight_g_missing_orders": sum(
            1 for order in selected_orders if order["total_weight_g"] is None
        ),
        "selected_mean_order_weight_g": round(mean_weight_g, 2),
        "selected_period_start": min(
            (order["order_datetime"] for order in selected_orders), default=None
        ),
        "selected_period_end": max(
            (order["order_datetime"] for order in selected_orders), default=None
        ),
        "selected_customer_states_top": Counter(
            order["customer_state"] for order in selected_orders
        ).most_common(10),
        "selected_seller_states": dict(sorted(Counter(
            order["seller_state"] for order in selected_orders
        ).items())),
        "selected_mean_actual_delivery_days": round(statistics.mean(actual_days), 2)
        if actual_days else None,
        "selected_mean_estimated_delivery_days": round(statistics.mean(estimated_days), 2)
        if estimated_days else None,
        "selected_delivered_late_orders": sum(
            1 for order in selected_orders if order["delivered_late"] is True
        ),
        "freight_model_pair_count": len(pair_average),
        "freight_model_pair_observations": freight_model["pair_observations"],
    }
    return OlistTransformationResult(
        orders=selected_orders,
        sku_catalogue=sku_catalogue,
        seller_catalogue=seller_catalogue,
        quality_stats=stats,
        freight_model=freight_model,
    )


def _olist_metadata(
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
) -> dict[str, Any]:
    period_start = min(order["order_datetime"] for order in orders)[:10]
    period_end = max(order["order_datetime"] for order in orders)[:10]
    metadata: dict[str, Any] = {
        "generator": "logimind.data.real_world.olist_pipeline",
        "source": OLIST_SOURCE_NAME,
        "source_url": OLIST_SOURCE_URL,
        "source_license": OLIST_LICENSE,
        "downloaded_at": OLIST_DOWNLOADED_AT,
        "data_period": f"{period_start}/{period_end}",
        "is_synthetic": is_synthetic,
        "is_derived": is_derived,
        "transformation_version": OLIST_TRANSFORMATION_VERSION,
        "inventory_snapshot_at": None,
        "currency": "BRL",
        "unit_system": "integer order-item units (each Olist item row = 1 unit); order count for capacity",
        "scenario_type": scenario_type,
        "assumptions": assumptions,
        "limitations": limitations,
        "field_provenance": field_provenance,
        "subset_rule": subset_rule,
    }
    if seed is not None:
        metadata["seed"] = seed
    return metadata


def _olist_limitations() -> list[str]:
    return [
        "Olist is a Brazilian marketplace dataset, not a warehouse inventory/capacity dataset.",
        ("Sellers are marketplace merchants, not Olist warehouses; treating a seller as a "
        "fulfillment node is an explicit modeling assumption."),
        ("Multi-seller orders are excluded from the Policy A subset because one order cannot be "
        "split across facilities under Policy A."),
        ("Olist has no per-seller inventory snapshots, warehouse order capacity, or counterfactual "
        "warehouse-to-order shipping costs."),
        ("Freight_value is an observed per-order-item freight charge in BRL; whole-order freight "
        "is summed only for single-seller orders."),
        ("Customer identifiers and postal prefixes are not exported; only coarse state codes are "
        "used for route-cost derivation in intermediate files."),
        ("Acquisition used a public Hugging Face mirror because direct Kaggle download required "
        "login/browser limits; source license is CC BY-NC-SA 4.0."),
    ]


def _sku_entries(sku_catalogue: dict[str, str]) -> list[dict[str, str]]:
    return [
        {"sku_id": sku_id, "name": name}
        for sku_id, name in sorted(sku_catalogue.items())
    ]


def _warehouse_names(seller_catalogue: dict[str, dict[str, str]]) -> dict[str, str]:
    return {
        seller_key: (
            f"Olist seller {info['source_seller_id'][:8]} "
            f"({info['city']}/{info['state']}) - fulfillment-node proxy, not observed warehouse"
        )
        for seller_key, info in seller_catalogue.items()
    }


def build_olist_observed_dataset(
    result: OlistTransformationResult,
) -> dict[str, Any]:
    """Observed single-seller subset with actual seller routes and freight sums."""
    orders = sorted(result.orders, key=lambda item: item["order_id"])
    sku_ids = sorted(result.sku_catalogue)
    warehouse_ids = sorted(result.seller_catalogue)
    names = _warehouse_names(result.seller_catalogue)
    assigned: dict[str, list[dict[str, Any]]] = {wid: [] for wid in warehouse_ids}
    for order in orders:
        assigned[order["seller_id"]].append(order)

    warehouses = []
    for warehouse_id in warehouse_ids:
        required = {sku_id: 0 for sku_id in sku_ids}
        for order in assigned[warehouse_id]:
            for sku_id, quantity in order["items"].items():
                required[sku_id] += quantity
        warehouses.append({
            "warehouse_id": warehouse_id,
            "name": names[warehouse_id],
            "capacity_orders": len(assigned[warehouse_id]),
            "inventory": required,
        })

    canonical_orders = [
        {
            "order_id": order["order_id"],
            "items": dict(order["items"]),
            "shipping_costs": {order["seller_id"]: order["freight_brl"]},
        }
        for order in orders
    ]
    return {
        "schema_version": "1.0",
        "dataset_id": OLIST_SCENARIO_IDS["observed"],
        "name": "Olist observed single-seller orders with observed actual-seller freight",
        "description": (
            "Delivered single-seller Olist orders from four sellers; actual seller route uses "
            "summed observed order-item freight_value in BRL. Seller-as-fulfillment-node and "
            "minimal derived inventory/capacity are explicit assumptions."
        ),
        "policy": "A",
        "metadata": _olist_metadata(
            scenario_type="observed_data_subset",
            orders=orders,
            is_synthetic=False,
            is_derived=False,
            assumptions=[
                ("Observed seller_id is used as a fulfillment-node proxy; it is not an Olist "
                "warehouse or observed facility capacity."),
                ("Only the actual seller route is included because counterfactual seller-to-order "
                "freight is not observed; omitted seller keys mean unavailable routes."),
                ("Inventory equals observed selected SKU demand per actual seller and capacity "
                "equals that seller's selected order count solely to satisfy canonical schema."),
                ("Each Olist order_item row is treated as one unit; quantity is the count of rows "
                "for that product."),
            ],
            limitations=_olist_limitations() + [
                ("Scenario A has a single available route per order, so it verifies observed "
                "freight/order flow rather than multi-seller optimization."),
            ],
            field_provenance={
                "observed": [
                    "orders[].order_id (source order_id)",
                    "orders[].items (product_id rows aggregated)",
                    "skus[] (product_id/category)",
                    "orders[].shipping_costs actual-seller value (sum of observed freight_value)",
                    "warehouses[].warehouse_id (observed seller_id)",
                ],
                "derived": [
                    "orders[].items quantities (count of order_item rows)",
                    "orders[].shipping_costs (sum of item freight_value per single-seller order)",
                    "warehouses[].capacity_orders",
                    "warehouses[].inventory",
                ],
                "simulated": [],
                "assumed": [
                    "seller_id as fulfillment-node proxy",
                    "only actual-seller route available",
                ],
            },
            subset_rule=result.quality_stats["subset_rule"],
        ),
        "skus": _sku_entries(result.sku_catalogue),
        "warehouses": warehouses,
        "orders": canonical_orders,
    }


def _pair_average_freight(
    freight_model: dict[str, Any],
    seller_state: str,
    customer_state: str,
) -> float:
    pair_key = f"{seller_state}->{customer_state}"
    pair = freight_model["state_pair_average"].get(pair_key)
    if pair:
        return float(pair["mean_freight_brl"])
    customer = freight_model["customer_state_average"].get(customer_state)
    if customer:
        return float(customer["mean_freight_brl"])
    return float(freight_model["global_mean_freight_brl"])


def _olist_derived_route_cost(
    order: dict[str, Any],
    candidate_state: str,
    freight_model: dict[str, Any],
    mean_weight_g: float,
) -> float:
    base = _pair_average_freight(freight_model, candidate_state, order["customer_state"])
    weight = order.get("total_weight_g")
    weight_factor = 1.0
    if weight is not None and mean_weight_g > 0:
        weight_factor = max(0.5, min(2.0, float(weight) / mean_weight_g))
    return round(max(1.0, base * weight_factor), 2)


def build_olist_derived_dataset(
    result: OlistTransformationResult,
    *,
    inventory_buffer_pct: float = 0.10,
    capacity_buffer_pct: float = 0.10,
) -> dict[str, Any]:
    """Derived multi-seller network: actual route observed, alternatives derived."""
    orders = sorted(result.orders, key=lambda item: item["order_id"])
    sku_ids = sorted(result.sku_catalogue)
    warehouse_ids = sorted(result.seller_catalogue)
    names = _warehouse_names(result.seller_catalogue)
    mean_weight = float(result.quality_stats.get("selected_mean_order_weight_g") or 1.0)
    assigned: dict[str, list[dict[str, Any]]] = {wid: [] for wid in warehouse_ids}
    for index, order in enumerate(orders):
        assigned[warehouse_ids[index % len(warehouse_ids)]].append(order)

    warehouses = []
    for warehouse_id in warehouse_ids:
        required = {sku_id: 0 for sku_id in sku_ids}
        for order in assigned[warehouse_id]:
            for sku_id, quantity in order["items"].items():
                required[sku_id] += quantity
        inventory = {
            sku_id: stock + (math.ceil(stock * inventory_buffer_pct) if stock > 0 else 0)
            for sku_id, stock in required.items()
        }
        count = len(assigned[warehouse_id])
        capacity = count + (math.ceil(count * capacity_buffer_pct) if count > 0 else 0)
        warehouses.append({
            "warehouse_id": warehouse_id,
            "name": names[warehouse_id],
            "capacity_orders": capacity,
            "inventory": inventory,
        })

    canonical_orders = []
    for order in orders:
        shipping_costs: dict[str, float] = {}
        for warehouse_id in warehouse_ids:
            seller_info = result.seller_catalogue[warehouse_id]
            if warehouse_id == order["seller_id"]:
                shipping_costs[warehouse_id] = order["freight_brl"]
            else:
                shipping_costs[warehouse_id] = _olist_derived_route_cost(
                    order,
                    seller_info["state"],
                    result.freight_model,
                    mean_weight,
                )
        canonical_orders.append({
            "order_id": order["order_id"],
            "items": dict(order["items"]),
            "shipping_costs": shipping_costs,
        })

    return {
        "schema_version": "1.0",
        "dataset_id": OLIST_SCENARIO_IDS["derived"],
        "name": "Olist derived multi-seller network (observed actual route, derived alternatives)",
        "description": (
            "Observed single-seller Olist orders/SKUs with four seller nodes. Actual-seller route "
            "keeps observed summed freight; alternative seller routes use a derived state-pair "
            "average freight proxy scaled by observed order weight. Inventory/capacity are "
            "derived round-robin buffers."
        ),
        "policy": "A",
        "metadata": _olist_metadata(
            scenario_type="derived_data",
            orders=orders,
            is_synthetic=False,
            is_derived=True,
            assumptions=[
                "Four observed Olist sellers are fulfillment-node proxies, not observed warehouses.",
                ("Orders are assigned round-robin by sorted order_id to derive stock/capacity "
                f"with {inventory_buffer_pct:.0%} inventory and {capacity_buffer_pct:.0%} capacity "
                "ceiling buffers."),
                ("Actual-seller shipping cost is the observed summed order-item freight_value in "
                "BRL; alternative seller costs are derived as state-pair mean observed freight "
                "(fallback customer-state mean, then global mean), multiplied by the order's "
                "observed total product weight divided by mean selected order weight (clamped "
                "0.5..2.0), rounded to 2 decimals and min 1.0 BRL."),
                "Every alternative route is available; missing routes are not inferred.",
            ],
            limitations=_olist_limitations() + [
                ("Alternative seller route costs are a derived proxy, not observed quotes; results "
                "must not be read as real marketplace cost savings."),
            ],
            field_provenance={
                "observed": [
                    "orders[].order_id",
                    "orders[].items",
                    "skus[]",
                    "orders[].shipping_costs[actual seller] (observed summed freight_value)",
                    "warehouses[].warehouse_id (observed seller_id)",
                ],
                "derived": [
                    "orders[].shipping_costs[other sellers] (state-pair average + weight factor)",
                    "orders[].items quantities (count of order_item rows)",
                    "warehouses[].inventory",
                    "warehouses[].capacity_orders",
                ],
                "simulated": [],
                "assumed": ["seller_id as fulfillment-node proxy"],
            },
            subset_rule=result.quality_stats["subset_rule"],
        ),
        "skus": _sku_entries(result.sku_catalogue),
        "warehouses": warehouses,
        "orders": canonical_orders,
    }


def build_olist_simulated_dataset(
    result: OlistTransformationResult,
    *,
    seed: int = OLIST_SIMULATION_SEED,
) -> dict[str, Any]:
    """Seeded operational simulation for all logistics fields using observed orders."""
    orders = sorted(result.orders, key=lambda item: item["order_id"])
    sku_ids = sorted(result.sku_catalogue)
    warehouse_ids = sorted(result.seller_catalogue)
    names = _warehouse_names(result.seller_catalogue)
    rng = random.Random(seed)
    assignment = {order["order_id"]: rng.choice(warehouse_ids) for order in orders}
    assigned: dict[str, list[dict[str, Any]]] = {wid: [] for wid in warehouse_ids}
    for order in orders:
        assigned[assignment[order["order_id"]]].append(order)

    max_capacity_buffer = max(1, len(orders) // 20)
    warehouses = []
    for warehouse_id in warehouse_ids:
        required = {sku_id: 0 for sku_id in sku_ids}
        for order in assigned[warehouse_id]:
            for sku_id, quantity in order["items"].items():
                required[sku_id] += quantity
        inventory = {
            sku_id: stock + (rng.randint(0, 5) if stock > 0 else 0)
            for sku_id, stock in required.items()
        }
        capacity = len(assigned[warehouse_id]) + rng.randint(0, max_capacity_buffer)
        warehouses.append({
            "warehouse_id": warehouse_id,
            "name": names[warehouse_id],
            "capacity_orders": capacity,
            "inventory": inventory,
        })

    canonical_orders = []
    for order in orders:
        costs: dict[str, float] = {}
        guaranteed = assignment[order["order_id"]]
        weight_kg = float(order.get("total_weight_g") or 0) / 1000.0
        for index, warehouse_id in enumerate(warehouse_ids):
            if warehouse_id != guaranteed and rng.random() >= 0.90:
                continue
            value = (
                0.012 * float(order["merchandise_value_brl"]) * (1.0 + 0.10 * index)
                + 0.60 * weight_kg
                + rng.uniform(0.0, 8.0)
            )
            costs[warehouse_id] = round(max(1.0, value), 2)
        canonical_orders.append({
            "order_id": order["order_id"],
            "items": dict(order["items"]),
            "shipping_costs": costs,
        })

    return {
        "schema_version": "1.0",
        "dataset_id": OLIST_SCENARIO_IDS["simulated"],
        "name": "Olist simulated operational scenario (seeded logistics fields)",
        "description": (
            "Observed Olist orders/SKUs plus seeded simulated seller inventories, capacities, "
            "route availability, and shipping costs in BRL using observed order price and "
            "product weight. All logistics fields are simulated."
        ),
        "policy": "A",
        "metadata": _olist_metadata(
            scenario_type="operational_simulation",
            orders=orders,
            is_synthetic=True,
            is_derived=True,
            seed=seed,
            assumptions=[
                (f"Python random.Random({seed}) selects a hidden feasible warehouse assignment "
                "for each order."),
                ("Capacity = assigned order count + UniformInteger(0, max(1, n//20)); inventory "
                "= assigned SKU demand + UniformInteger(0,5) when positive."),
                ("Shipping cost = max(1.0, 0.012 * observed merchandise BRL * (1 + 0.10 * "
                "warehouse_index) + 0.60 * observed total product weight kg + Uniform(0,8)) BRL; "
                "non-hidden routes omitted with probability 10%."),
            ],
            limitations=_olist_limitations() + [
                ("All facility capacity, inventory, route availability, and cost fields are "
                "simulated; this scenario does not represent real seller logistics."),
            ],
            field_provenance={
                "observed": [
                    "orders[].order_id",
                    "orders[].items",
                    "skus[]",
                    "source merchandise value and product weight used as simulation covariates",
                ],
                "derived": [],
                "simulated": [
                    "warehouses[].inventory",
                    "warehouses[].capacity_orders",
                    "orders[].shipping_costs",
                ],
                "assumed": ["seller_id as fulfillment-node proxy"],
            },
            subset_rule=result.quality_stats["subset_rule"],
        ),
        "skus": _sku_entries(result.sku_catalogue),
        "warehouses": warehouses,
        "orders": canonical_orders,
    }


def build_olist_infeasible_dataset(
    result: OlistTransformationResult,
    *,
    max_orders: int = 12,
) -> dict[str, Any]:
    """Controlled infeasibility: total capacity = selected orders - 1."""
    all_orders = sorted(result.orders, key=lambda item: item["order_id"])
    selected = all_orders[:max_orders]
    if len(selected) < 2:
        raise ValueError("At least two Olist orders are required")
    sku_ids = sorted(result.sku_catalogue)
    warehouse_ids = sorted(result.seller_catalogue)[:2]
    names = _warehouse_names(result.seller_catalogue)
    totals = {sku_id: 0 for sku_id in sku_ids}
    for order in selected:
        for sku_id, quantity in order["items"].items():
            totals[sku_id] += quantity
    total_capacity = len(selected) - 1
    first_capacity = total_capacity // 2
    capacities = [first_capacity, total_capacity - first_capacity]
    warehouses = [
        {
            "warehouse_id": warehouse_id,
            "name": names[warehouse_id],
            "capacity_orders": capacities[index],
            "inventory": copy.deepcopy(totals),
        }
        for index, warehouse_id in enumerate(warehouse_ids)
    ]
    mean_weight = float(result.quality_stats.get("selected_mean_order_weight_g") or 1.0)
    canonical_orders = []
    for order in selected:
        costs = {
            warehouse_id: _olist_derived_route_cost(
                order,
                result.seller_catalogue[warehouse_id]["state"],
                result.freight_model,
                mean_weight,
            )
            for warehouse_id in warehouse_ids
        }
        canonical_orders.append({
            "order_id": order["order_id"],
            "items": dict(order["items"]),
            "shipping_costs": costs,
        })
    return {
        "schema_version": "1.0",
        "dataset_id": OLIST_SCENARIO_IDS["infeasible"],
        "name": "Olist controlled infeasible scenario (capacity n-1)",
        "description": (
            "First 12 observed Olist single-seller orders with two seller-node warehouses whose "
            "total capacity is one less than the order count. Infeasible under Policy A by "
            "capacity proof."
        ),
        "policy": "A",
        "metadata": _olist_metadata(
            scenario_type="controlled_infeasible",
            orders=selected,
            is_synthetic=True,
            is_derived=True,
            assumptions=[
                ("Two virtual seller-node warehouses have total capacity = order_count - 1, "
                "proving Policy A infeasibility regardless of inventory or cost."),
                ("Inventory is total observed demand copied to each node; shipping costs use "
                "the derived state-pair/weight proxy formula."),
            ],
            limitations=_olist_limitations() + [
                "Infeasibility is deliberately constructed for status testing, not observed.",
            ],
            field_provenance={
                "observed": ["orders[].order_id", "orders[].items", "skus[]"],
                "derived": [
                    "warehouses[]",
                    "warehouses[].inventory",
                    "warehouses[].capacity_orders",
                    "orders[].shipping_costs",
                ],
                "simulated": [],
                "assumed": ["seller_id as fulfillment-node proxy"],
            },
            subset_rule=result.quality_stats["subset_rule"],
        ),
        "skus": _sku_entries(result.sku_catalogue),
        "warehouses": warehouses,
        "orders": canonical_orders,
    }


def build_all_olist_scenarios(result: OlistTransformationResult) -> list[dict[str, Any]]:
    return [
        build_olist_observed_dataset(result),
        build_olist_derived_dataset(result),
        build_olist_simulated_dataset(result),
        build_olist_infeasible_dataset(result),
    ]
