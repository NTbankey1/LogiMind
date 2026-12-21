"""Clean and transform UCI Online Retail rows into observed order records.

Only fields present in the source are treated as observed: InvoiceNo,
StockCode, Description, Quantity, InvoiceDate, UnitPrice, and Country. CustomerID
is never exported or persisted; it is only counted for the missing-data report.
"""

from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from .xlsx_reader import read_xlsx_dicts

SOURCE_NAME = "UCI Online Retail"
SOURCE_URL = "https://archive.ics.uci.edu/dataset/352/online+retail"
SOURCE_DIRECT_URL = "https://archive.ics.uci.edu/static/public/352/online+retail.zip"
SOURCE_LICENSE = "CC BY 4.0 (Creative Commons Attribution 4.0 International)"
SOURCE_ATTRIBUTION = (
    "Chen, D. (2015). Online Retail [Dataset]. UCI Machine Learning Repository. "
    "https://doi.org/10.24432/C5BW33."
)
SOURCE_DOI = "10.24432/C5BW33"
DOWNLOADED_AT = "2026-12-22"
TRANSFORMATION_VERSION = "1.0.0"
RAW_ZIP_FILENAME = "online+retail.zip"
RAW_XLSX_FILENAME = "Online Retail.xlsx"
RAW_ZIP_SHA256 = "f5385cbb54bbebf7196389109c6b0621faab0c304e3702548165e71c84aede8b"
RAW_XLSX_SHA256 = "43465a06f2ccf7c8b5bd2892bc7defb52f97487934fe93b16ae4c3936424676d"

PRODUCT_CODE_RE = re.compile(r"^\d{5}[A-Za-z]{0,3}$")
SAFE_ID_RE = re.compile(r"[^A-Za-z0-9_-]+")
EXCEL_EPOCH = datetime(1899, 12, 30)


@dataclass(frozen=True)
class SelectionConfig:
    """Deterministic subset rule applied after line-level cleaning."""

    window_start: datetime = datetime(2011, 11, 1, 0, 0, 0)
    window_end: datetime = datetime(2011, 12, 1, 0, 0, 0)
    max_order_skus: int = 3
    max_order_units: int = 50
    top_skus: int = 100
    max_orders: int = 200


@dataclass
class OrderRecord:
    order_id: str
    source_invoice_no: str
    items: dict[str, int]
    order_datetime: str
    merchandise_value_gbp: float
    total_quantity: int
    sku_count: int


@dataclass
class TransformationResult:
    orders: list[OrderRecord]
    sku_catalogue: dict[str, str]
    quality_stats: dict[str, Any] = field(default_factory=dict)

    def orders_as_dicts(self) -> list[dict[str, Any]]:
        return [asdict(order) for order in self.orders]


def excel_serial_to_datetime(serial: str | float) -> datetime:
    value = float(serial)
    if not math.isfinite(value):
        raise ValueError(f"Invalid Excel date serial: {serial!r}")
    return EXCEL_EPOCH + timedelta(days=value)


def normalize_order_id(invoice_no: str) -> str:
    cleaned = SAFE_ID_RE.sub("-", invoice_no.strip().upper()).strip("-")
    if not cleaned:
        raise ValueError("Empty InvoiceNo")
    return f"INV-{cleaned}"


def normalize_sku_id(stock_code: str) -> str:
    cleaned = SAFE_ID_RE.sub("-", stock_code.strip().upper()).strip("-")
    if not cleaned:
        raise ValueError("Empty StockCode")
    return f"OR-{cleaned}"


def _parse_int(value: str | None) -> int | None:
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number) or not number.is_integer():
        return None
    return int(number)


def _parse_float(value: str | None) -> float | None:
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number):
        return None
    return number


def clean_source_rows(
    rows: Iterable[dict[str, str | None]],
    config: SelectionConfig | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Apply line-level cleaning rules and collect window lines plus statistics."""
    settings = config or SelectionConfig()
    stats: dict[str, Any] = {
        "source_columns": [
            "InvoiceNo",
            "StockCode",
            "Description",
            "Quantity",
            "InvoiceDate",
            "UnitPrice",
            "CustomerID",
            "Country",
        ],
        "raw_rows": 0,
        "missing_values": Counter(),
        "line_rejections": Counter(),
        "clean_rows_total": 0,
        "clean_rows_in_window": 0,
        "unique_invoices_total": set(),
        "unique_product_codes_total": set(),
        "duplicate_order_sku_extra_rows_total": 0,
        "duplicate_order_sku_extra_rows_in_window": 0,
        "missing_description_clean_rows_total": 0,
        "missing_customer_id_rows_total": 0,
        "min_datetime": None,
        "max_datetime": None,
        "top_countries_by_rows": Counter(),
    }
    seen_invoice_sku: set[tuple[str, str]] = set()
    window_invoice_sku: set[tuple[str, str]] = set()
    window_lines: list[dict[str, Any]] = []

    for row in rows:
        stats["raw_rows"] += 1
        for column in stats["source_columns"]:
            value = row.get(column)
            if value is None or str(value).strip() == "":
                stats["missing_values"][column] += 1
                if column == "CustomerID":
                    stats["missing_customer_id_rows_total"] += 1

        invoice_raw = row.get("InvoiceNo")
        stock_raw = row.get("StockCode")
        quantity_raw = row.get("Quantity")
        date_raw = row.get("InvoiceDate")
        price_raw = row.get("UnitPrice")

        if any(value is None for value in (invoice_raw, stock_raw, quantity_raw, date_raw, price_raw)):
            stats["line_rejections"]["missing_core_field"] += 1
            continue

        assert invoice_raw is not None
        assert stock_raw is not None
        invoice = str(invoice_raw).strip()
        stock_code = str(stock_raw).strip()
        if invoice.lower().startswith("c"):
            stats["line_rejections"]["cancellation_invoice"] += 1
            continue
        quantity = _parse_int(quantity_raw)
        unit_price = _parse_float(price_raw)
        if quantity is None or unit_price is None:
            stats["line_rejections"]["invalid_numeric_value"] += 1
            continue
        if quantity <= 0:
            stats["line_rejections"]["non_positive_quantity"] += 1
            continue
        if unit_price <= 0:
            stats["line_rejections"]["non_positive_unit_price"] += 1
            continue
        if not PRODUCT_CODE_RE.fullmatch(stock_code):
            stats["line_rejections"]["non_product_stock_code"] += 1
            continue
        try:
            invoice_dt = excel_serial_to_datetime(str(date_raw))
        except (TypeError, ValueError):
            stats["line_rejections"]["invalid_invoice_date"] += 1
            continue

        description_raw = row.get("Description")
        description = str(description_raw).strip() if description_raw is not None else ""
        if not description:
            stats["missing_description_clean_rows_total"] += 1
        country_raw = row.get("Country")
        country = str(country_raw).strip() if country_raw is not None else "Unknown"

        stats["clean_rows_total"] += 1
        stats["unique_invoices_total"].add(invoice)
        stats["unique_product_codes_total"].add(stock_code)
        stats["top_countries_by_rows"][country] += 1
        if stats["min_datetime"] is None or invoice_dt < stats["min_datetime"]:
            stats["min_datetime"] = invoice_dt
        if stats["max_datetime"] is None or invoice_dt > stats["max_datetime"]:
            stats["max_datetime"] = invoice_dt

        key = (invoice, stock_code)
        if key in seen_invoice_sku:
            stats["duplicate_order_sku_extra_rows_total"] += 1
        else:
            seen_invoice_sku.add(key)

        if settings.window_start <= invoice_dt < settings.window_end:
            stats["clean_rows_in_window"] += 1
            if key in window_invoice_sku:
                stats["duplicate_order_sku_extra_rows_in_window"] += 1
            else:
                window_invoice_sku.add(key)
            window_lines.append({
                "invoice": invoice,
                "stock_code": stock_code,
                "description": description,
                "quantity": quantity,
                "unit_price": unit_price,
                "datetime": invoice_dt,
                "country": country,
            })
    return window_lines, stats


def build_transformation_result(
    window_lines: list[dict[str, Any]],
    stats: dict[str, Any],
    config: SelectionConfig | None = None,
) -> TransformationResult:
    """Build normalized observed order records and the selected SKU catalogue."""
    settings = config or SelectionConfig()
    orders: list[OrderRecord] = []
    sku_catalogue: dict[str, str] = {}
    selected_sku_codes: set[str] = set()
    selected_codes_without_description: set[str] = set()
    invoices: dict[str, dict[str, Any]] = {}
    descriptions: dict[str, Counter[str]] = defaultdict(Counter)
    for line in window_lines:
        record = invoices.setdefault(line["invoice"], {
            "items": defaultdict(int),
            "date": line["datetime"],
            "merchandise_value": 0.0,
            "descriptions": Counter(),
        })
        record["items"][line["stock_code"]] += line["quantity"]
        record["date"] = min(record["date"], line["datetime"])
        record["merchandise_value"] += line["unit_price"] * line["quantity"]
        if line["description"]:
            record["descriptions"][line["description"]] += 1
            descriptions[line["stock_code"]][line["description"]] += 1

    candidate_invoice_ids: list[str] = []
    sku_popularity: Counter[str] = Counter()
    for invoice, record in invoices.items():
        items = record["items"]
        sku_count = len(items)
        total_quantity = sum(items.values())
        if sku_count <= settings.max_order_skus and total_quantity <= settings.max_order_units:
            candidate_invoice_ids.append(invoice)
            for stock_code in items:
                sku_popularity[stock_code] += 1

    top_sku_codes = {
        code
        for code, _ in sorted(
            sku_popularity.items(),
            key=lambda item: (-item[1], item[0]),
        )[: settings.top_skus]
    }

    eligible_invoices = [
        invoice
        for invoice in candidate_invoice_ids
        if set(invoices[invoice]["items"]).issubset(top_sku_codes)
    ]
    eligible_invoices.sort(key=lambda invoice: (invoices[invoice]["date"], invoice))
    selected_invoice_ids = eligible_invoices[: settings.max_orders]

    orders: list[OrderRecord] = []
    sku_catalogue: dict[str, str] = {}
    selected_sku_codes: set[str] = set()
    selected_codes_without_description: set[str] = set()
    for invoice in selected_invoice_ids:
        record = invoices[invoice]
        items = {
            normalize_sku_id(code): quantity
            for code, quantity in sorted(record["items"].items())
        }
        selected_sku_codes.update(record["items"].keys())
        selected_codes_without_description.update(
            code for code in record["items"] if not descriptions.get(code)
        )
        orders.append(OrderRecord(
            order_id=normalize_order_id(invoice),
            source_invoice_no=invoice,
            items=items,
            order_datetime=record["date"].isoformat(),
            merchandise_value_gbp=round(float(record["merchandise_value"]), 2),
            total_quantity=sum(items.values()),
            sku_count=len(items),
        ))

    for stock_code in sorted(selected_sku_codes):
        if descriptions.get(stock_code):
            name = descriptions[stock_code].most_common(1)[0][0]
        else:
            name = f"Product {stock_code}"
        sku_catalogue[normalize_sku_id(stock_code)] = name

    stats_summary = {
        "analysis_window_start": settings.window_start.isoformat(),
        "analysis_window_end": settings.window_end.isoformat(),
        "subset_rule": (
            f"November 2011 invoices with 1-{settings.max_order_skus} distinct product SKUs and "
            f"total quantity <= {settings.max_order_units}; top {settings.top_skus} SKUs by "
            f"invoice count; first {settings.max_orders} invoices ordered by timestamp then InvoiceNo."
        ),
        "raw_rows": stats["raw_rows"],
        "missing_values": dict(stats["missing_values"]),
        "line_rejections": dict(stats["line_rejections"]),
        "clean_rows_total": stats["clean_rows_total"],
        "clean_rows_in_window": stats["clean_rows_in_window"],
        "unique_invoices_total": len(stats["unique_invoices_total"]),
        "unique_product_codes_total": len(stats["unique_product_codes_total"]),
        "duplicate_order_sku_extra_rows_total": stats["duplicate_order_sku_extra_rows_total"],
        "duplicate_order_sku_extra_rows_in_window": stats["duplicate_order_sku_extra_rows_in_window"],
        "missing_description_clean_rows_total": stats["missing_description_clean_rows_total"],
        "missing_customer_id_rows_total": stats["missing_customer_id_rows_total"],
        "min_datetime": stats["min_datetime"].isoformat() if stats["min_datetime"] else None,
        "max_datetime": stats["max_datetime"].isoformat() if stats["max_datetime"] else None,
        "top_countries_by_rows": stats["top_countries_by_rows"].most_common(10),
        "window_invoices": len(invoices),
        "candidate_invoices_after_order_size_filter": len(candidate_invoice_ids),
        "eligible_invoices_with_top_skus": len(eligible_invoices),
        "selected_orders": len(orders),
        "selected_skus": len(sku_catalogue),
        "selected_total_line_items": sum(order.sku_count for order in orders),
        "selected_total_units": sum(order.total_quantity for order in orders),
        "selected_units_min": min((order.total_quantity for order in orders), default=0),
        "selected_units_max": max((order.total_quantity for order in orders), default=0),
        "selected_merchandise_value_gbp_total": round(
            sum(order.merchandise_value_gbp for order in orders), 2
        ),
        "selected_period_start": min(
            (order.order_datetime for order in orders), default=None
        ),
        "selected_period_end": max(
            (order.order_datetime for order in orders), default=None
        ),
        "selected_skus_missing_description": len(selected_codes_without_description),
    }
    return TransformationResult(
        orders=orders,
        sku_catalogue=sku_catalogue,
        quality_stats=stats_summary,
    )


def transform_online_retail(
    xlsx_path: Path,
    config: SelectionConfig | None = None,
) -> TransformationResult:
    """Read and clean the raw workbook, then select a deterministic subset."""
    settings = config or SelectionConfig()
    window_lines, stats = clean_source_rows(read_xlsx_dicts(xlsx_path), settings)
    return build_transformation_result(window_lines, stats, settings)
