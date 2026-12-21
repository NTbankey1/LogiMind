"""CLI pipeline: acquire check -> transform -> validate -> feasibility -> report.

Usage from repository root:
    python -m logimind.data.real_world.pipeline \
        --raw-xlsx "data/raw/uci_online_retail/Online Retail.xlsx" \
        --raw-zip "data/raw/uci_online_retail/online+retail.zip" \
        --output-dir data/real_world \
        --reports-dir reports/real-world-data
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

from scripts.check_feasibility import check_dataset_feasibility
from scripts.validate_dataset import load_json_schema, validate_dataset_data

from .scenarios import build_all_scenarios
from .transformer import (
    DOWNLOADED_AT,
    RAW_XLSX_FILENAME,
    RAW_XLSX_SHA256,
    RAW_ZIP_FILENAME,
    RAW_ZIP_SHA256,
    SOURCE_ATTRIBUTION,
    SOURCE_DIRECT_URL,
    SOURCE_DOI,
    SOURCE_LICENSE,
    SOURCE_NAME,
    SOURCE_URL,
    TRANSFORMATION_VERSION,
    TransformationResult,
    transform_online_retail,
)

ROOT = Path(__file__).resolve().parents[4]
DEFAULT_SCHEMA_PATH = ROOT / "data" / "schema" / "dataset.schema.json"


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _necessary_conditions(dataset: dict[str, Any]) -> dict[str, Any]:
    orders = dataset["orders"]
    warehouses = dataset["warehouses"]
    total_capacity = sum(w["capacity_orders"] for w in warehouses)
    demand: dict[str, int] = {sku["sku_id"]: 0 for sku in dataset["skus"]}
    for order in orders:
        for sku_id, quantity in order["items"].items():
            demand[sku_id] += quantity
    supply = {
        sku_id: sum(w["inventory"].get(sku_id, 0) for w in warehouses)
        for sku_id in demand
    }
    capacity_ok = total_capacity >= len(orders)
    stock_ok = all(supply[sku_id] >= demand[sku_id] for sku_id in demand)
    routes_ok = all(bool(order["shipping_costs"]) for order in orders)
    return {
        "capacity_necessary_ok": capacity_ok,
        "inventory_necessary_ok": stock_ok,
        "every_order_has_route": routes_ok,
        "total_capacity": total_capacity,
        "total_orders": len(orders),
        "demand_by_sku": demand,
        "supply_by_sku": supply,
    }


def _validate_and_analyze(dataset: dict[str, Any], schema: dict[str, Any]) -> dict[str, Any]:
    valid, errors = validate_dataset_data(dataset, schema)
    analysis: dict[str, Any] = {
        "structural_and_business_valid": valid,
        "validation_errors": errors,
        "necessary_conditions": _necessary_conditions(dataset),
    }
    if valid:
        order_count = len(dataset["orders"])
        if order_count <= 20 or len(dataset["warehouses"]) == 1:
            oracle = check_dataset_feasibility(dataset, max_states=500_000)
            analysis["oracle_status"] = oracle.status.value
            analysis["oracle_states_explored"] = oracle.states_explored
            analysis["oracle_message"] = oracle.message
        else:
            analysis["oracle_status"] = "NOT_ENUMERATED_LARGE"
            analysis["oracle_message"] = (
                "Exhaustive oracle skipped for large multi-warehouse dataset; "
                "necessary conditions recorded and solver run is in experiment results."
            )
    return analysis


def _manifest_path(path: Path) -> str:
    try:
        return path.resolve().relative_to(ROOT.resolve()).as_posix()
    except ValueError:
        return path.name


def _raw_manifest(raw_zip: Path | None, raw_xlsx: Path, xlsx_hash: str) -> dict[str, Any]:
    files = [
        {
            "filename": raw_xlsx.name,
            "path": _manifest_path(raw_xlsx),
            "sha256": xlsx_hash,
            "size_bytes": raw_xlsx.stat().st_size,
        }
    ]
    if raw_zip is not None and raw_zip.is_file():
        files.insert(0, {
            "filename": raw_zip.name,
            "path": _manifest_path(raw_zip),
            "sha256": file_sha256(raw_zip),
            "size_bytes": raw_zip.stat().st_size,
        })
    return {
        "dataset_name": SOURCE_NAME,
        "source_url": SOURCE_URL,
        "direct_download_url": SOURCE_DIRECT_URL,
        "doi": SOURCE_DOI,
        "license": SOURCE_LICENSE,
        "attribution": SOURCE_ATTRIBUTION,
        "downloaded_at": DOWNLOADED_AT,
        "data_period": "2010-12-01/2011-12-09 (observed invoice timestamps in raw workbook)",
        "original_filenames": [RAW_ZIP_FILENAME, RAW_XLSX_FILENAME],
        "files": files,
        "storage_note": (
            "Raw files are stored under data/raw/ (git-ignored local scratch) and are not "
            "redistributed in this repository; canonical derived datasets are committed under "
            "data/real_world/ with CC BY 4.0 attribution."
        ),
        "known_limitations": [
            ("No warehouse/seller identifiers, facility locations, inventory snapshots, "
            "warehouse capacity, shipping/freight costs, package weight/dimensions, or "
            "delivery deadlines."),
            ("Transactions contain cancellation invoices (C-prefixed), negative quantities, "
            "zero/negative prices, missing CustomerID/Description values, and non-product "
            "stock codes (POST, DOT, M, etc.)."),
            "CustomerID is not exported or included in any generated canonical dataset.",
        ],
        "manual_download_procedure": (
            "Open https://archive.ics.uci.edu/dataset/352/online+retail in a browser, accept the "
            "CC BY 4.0 terms, download online+retail.zip, extract Online Retail.xlsx, and place "
            "both under data/raw/uci_online_retail/. Then rerun the pipeline command."
        ),
    }


def _write_reports(
    reports_dir: Path,
    manifest: dict[str, Any],
    result: TransformationResult,
    datasets: list[dict[str, Any]],
    analyses: dict[str, dict[str, Any]],
    output_dir: Path,
) -> None:
    reports_dir.mkdir(parents=True, exist_ok=True)
    stats = result.quality_stats

    (reports_dir / "raw_data_manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    manifest_lines = [
        "# Raw Data Manifest — UCI Online Retail",
        "",
        f"- **Dataset:** {manifest['dataset_name']}",
        "- **Publisher / creator:** Daqing Chen (University of East London / London South Bank University)",
        f"- **Source URL:** {manifest['source_url']}",
        f"- **Direct file URL:** {manifest['direct_download_url']}",
        f"- **DOI:** {manifest['doi']}",
        f"- **License:** {manifest['license']}",
        f"- **Attribution:** {manifest['attribution']}",
        f"- **Downloaded at:** {manifest['downloaded_at']}",
        f"- **Data period (raw):** {manifest['data_period']}",
        f"- **Raw archive filename:** `{RAW_ZIP_FILENAME}`",
        f"- **Workbook filename:** `{RAW_XLSX_FILENAME}`",
        f"- **Expected raw ZIP SHA-256:** `{RAW_ZIP_SHA256}`",
        f"- **Expected workbook SHA-256:** `{RAW_XLSX_SHA256}`",
        "",
        "## Files acquired locally",
        "",
        "| File | Size (bytes) | SHA-256 (verified) |",
        "| :--- | ---: | :--- |",
    ]
    for entry in manifest["files"]:
        manifest_lines.append(
            f"| `{entry['filename']}` | {entry['size_bytes']} | `{entry['sha256']}` |"
        )
    manifest_lines += [
        "",
        "## Attribution",
        "",
        manifest["attribution"],
        "",
        ("Raw files remain under `data/raw/` (git-ignored) and are not committed. Canonical "
        "datasets under `data/real_world/` include attribution metadata and are redistributed "
        "under the same CC BY 4.0 license."),
        "",
        "## Known limitations",
        "",
        *[f"- {item}" for item in manifest["known_limitations"]],
        "",
    ]
    (reports_dir / "RAW_DATA_MANIFEST.md").write_text(
        "\n".join(manifest_lines),
        encoding="utf-8",
    )

    payload = {
        "transformation_version": TRANSFORMATION_VERSION,
        "source": manifest,
        "quality_stats": stats,
        "datasets": [
            {
                "file": str((output_dir / f"{dataset['dataset_id']}.json").name),
                "dataset_id": dataset["dataset_id"],
                "dimensions": {
                    "warehouses": len(dataset["warehouses"]),
                    "orders": len(dataset["orders"]),
                    "skus": len(dataset["skus"]),
                },
                "metadata": dataset["metadata"],
                "analysis": analyses[dataset["dataset_id"]],
            }
            for dataset in datasets
        ],
    }
    (reports_dir / "transformation_stats.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    missing = stats["missing_values"]
    rejections = stats["line_rejections"]
    quality_lines = [
        "# Data Quality Report — UCI Online Retail Transformation",
        "",
        ("Generated by `python -m logimind.data.real_world.pipeline` from the verified raw workbook. "
        "This report separates observed source values, derived values, and simulated assumptions."),
        "",
        "## 1. Raw source profile",
        "",
        f"- Raw rows: **{stats['raw_rows']:,}** across 8 columns.",
        (f"- Clean positive product lines (full raw file): **{stats['clean_rows_total']:,}** "
        f"(**{stats['unique_invoices_total']:,}** invoices, "
        f"**{stats['unique_product_codes_total']:,}** product codes)."),
        f"- Observed timestamp range: **{stats['min_datetime']}** to **{stats['max_datetime']}**.",
        f"- Clean rows inside analysis window: **{stats['clean_rows_in_window']:,}**.",
        "",
        "### Missing values (raw rows)",
        "",
        "| Column | Missing count | Handling |",
        "| :--- | ---: | :--- |",
        f"| `CustomerID` | {missing.get('CustomerID', 0):,} | Never exported; customer-level data is dropped. |",
        f"| `Description` | {missing.get('Description', 0):,} | If a clean product line lacks description, SKU name falls back to `Product <StockCode>`; used by {stats['missing_description_clean_rows_total']:,} clean lines. |",
        f"| `InvoiceNo` | {missing.get('InvoiceNo', 0):,} | Line rejected as `missing_core_field`. |",
        f"| `StockCode` | {missing.get('StockCode', 0):,} | Line rejected as `missing_core_field`. |",
        f"| `Quantity` | {missing.get('Quantity', 0):,} | Line rejected as `missing_core_field`. |",
        f"| `InvoiceDate` | {missing.get('InvoiceDate', 0):,} | Line rejected as `missing_core_field`. |",
        f"| `UnitPrice` | {missing.get('UnitPrice', 0):,} | Line rejected as `missing_core_field`. |",
        f"| `Country` | {missing.get('Country', 0):,} | Not exported; country is not a warehouse location. |",
        "",
        "### Line-level cleaning exclusions",
        "",
        "| Rule | Rows excluded |",
        "| :--- | ---: |",
        f"| Missing core field | {rejections.get('missing_core_field', 0):,} |",
        f"| Cancellation invoice (`C` prefix) | {rejections.get('cancellation_invoice', 0):,} |",
        f"| Non-positive quantity | {rejections.get('non_positive_quantity', 0):,} |",
        f"| Non-positive unit price | {rejections.get('non_positive_unit_price', 0):,} |",
        f"| Non-product stock code | {rejections.get('non_product_stock_code', 0):,} |",
        f"| Invalid numeric value | {rejections.get('invalid_numeric_value', 0):,} |",
        f"| Invalid invoice date | {rejections.get('invalid_invoice_date', 0):,} |",
        "",
        (f"Duplicate invoice–SKU line pairs in the full clean set (extra rows beyond first): "
        f"**{stats['duplicate_order_sku_extra_rows_total']:,}**; in the analysis window: "
        f"**{stats['duplicate_order_sku_extra_rows_in_window']:,}**. Duplicate lines are summed "
        "into one order–SKU quantity."),
        "",
        "## 2. Deterministic observed subset",
        "",
        f"- Rule: {stats['subset_rule']}",
        f"- November 2011 clean invoices: **{stats['window_invoices']:,}**.",
        f"- Candidate invoices after order-size filter: **{stats['candidate_invoices_after_order_size_filter']:,}**.",
        f"- Eligible invoices using top SKUs: **{stats['eligible_invoices_with_top_skus']:,}**.",
        (f"- Selected orders: **{stats['selected_orders']}**; selected SKUs: **{stats['selected_skus']}**; "
        f"order–SKU line items: **{stats['selected_total_line_items']}**; total units: "
        f"**{stats['selected_total_units']:,}** (per-order units range "
        f"{stats['selected_units_min']}–{stats['selected_units_max']})."),
        (f"- Selected observed period: **{stats['selected_period_start']}** to "
        f"**{stats['selected_period_end']}**."),
        (f"- Observed merchandise value (UnitPrice × Quantity, GBP): "
        f"**£{stats['selected_merchandise_value_gbp_total']:,.2f}**."),
        f"- Selected SKUs with missing description: **{stats['selected_skus_missing_description']}**.",
        "",
        "## 3. Unit and currency consistency",
        "",
        ("- Source `UnitPrice` is documented by UCI as GBP per unit; `merchandise_value_gbp` uses "
        "that currency without conversion."),
        ("- Canonical datasets set metadata `currency = \"GBP\"`. Scenario A shipping cost `0.0` "
        "is a placeholder, not an observed freight rate. Scenarios B/C/D shipping costs are "
        "derived/simulated in GBP using explicit formulas documented in dataset metadata."),
        "- Order quantities are positive integers from the source (unit count), not weights or volumes.",
        "- Warehouse capacity is measured in orders, matching Policy A, not units/weight/volume.",
        "",
        "## 4. Generated datasets: validation and feasibility analysis",
        "",
        "| Dataset | warehouses | orders | SKUs | Schema + business validation | Necessary conditions | Oracle |",
        "| :--- | ---: | ---: | ---: | :--- | :--- | :--- |",
    ]
    for dataset in datasets:
        analysis = analyses[dataset["dataset_id"]]
        necessary = analysis["necessary_conditions"]
        necessary_result = (
            "pass" if (
                necessary["capacity_necessary_ok"]
                and necessary["inventory_necessary_ok"]
                and necessary["every_order_has_route"]
            ) else "fail"
        )
        quality_lines.append(
            f"| `{dataset['dataset_id']}` | {len(dataset['warehouses'])} | "
            f"{len(dataset['orders'])} | {len(dataset['skus'])} | "
            f"{'PASS' if analysis['structural_and_business_valid'] else 'FAIL'} | "
            f"{necessary_result} | {analysis.get('oracle_status', 'n/a')} |"
        )
    quality_lines += [
        "",
        "## 5. Data tests and failure handling",
        "",
        ("- Schema validation rejects undeclared SKU/warehouse references, duplicate IDs, missing "
        "inventory mappings, negative quantities/stock/capacity/costs, booleans in numeric fields, "
        "and Policy B fields."),
        ("- Missing shipping routes are represented by omitting the warehouse key; missing "
        "inventory is rejected rather than silently defaulted."),
        ("- Personal data: `CustomerID` is excluded from all outputs; invoice IDs are normalized "
        "transaction identifiers. No customer-level rows are committed."),
        "",
        "## 6. Provenance limitations",
        "",
        ("- Observed: invoice IDs (normalized), observed product codes and descriptions, observed "
        "positive quantities, observed unit prices used only for derived cost/value calculations."),
        ("- Derived: Scenario B virtual warehouses, inventory, capacity, and shipping-cost proxy; "
        "Scenario A minimal inventory/capacity completion."),
        ("- Simulated: Scenario C warehouses, inventory, capacity, route availability, shipping "
        "costs; Scenario D capacity shortage and virtual warehouses."),
        ("- Assumed: Scenario A single UK dispatch origin, zero-cost placeholder route, all-observed "
        "demand aggregation for minimal feasibility."),
        "- None of the scenarios contains observed warehouse inventory, capacity, or freight cost.",
        "",
    ]
    (reports_dir / "DATA_QUALITY_REPORT.md").write_text(
        "\n".join(quality_lines),
        encoding="utf-8",
    )


def run_pipeline(
    raw_xlsx: Path,
    raw_zip: Path | None,
    output_dir: Path,
    reports_dir: Path,
    schema_path: Path = DEFAULT_SCHEMA_PATH,
) -> dict[str, Any]:
    if not raw_xlsx.is_file():
        raise FileNotFoundError(
            f"Raw workbook not found: {raw_xlsx}. Download UCI Online Retail (CC BY 4.0) from "
            f"{SOURCE_DIRECT_URL}, extract {RAW_XLSX_FILENAME}, and place it there."
        )
    actual_xlsx_hash = file_sha256(raw_xlsx)
    if actual_xlsx_hash != RAW_XLSX_SHA256:
        raise ValueError(
            f"Raw workbook SHA-256 mismatch: expected {RAW_XLSX_SHA256}, got {actual_xlsx_hash}"
        )
    manifest = _raw_manifest(raw_zip, raw_xlsx, actual_xlsx_hash)
    if raw_zip is not None and raw_zip.is_file() and file_sha256(raw_zip) != RAW_ZIP_SHA256:
        raise ValueError("Raw ZIP SHA-256 mismatch")

    result = transform_online_retail(raw_xlsx)
    datasets = build_all_scenarios(
        result.orders,
        result.sku_catalogue,
        result.quality_stats["subset_rule"],
    )
    schema = load_json_schema(schema_path)
    analyses: dict[str, dict[str, Any]] = {}
    output_dir.mkdir(parents=True, exist_ok=True)
    for dataset in datasets:
        analyses[dataset["dataset_id"]] = _validate_and_analyze(dataset, schema)
        (output_dir / f"{dataset['dataset_id']}.json").write_text(
            json.dumps(dataset, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

    observed_subset = {
        "source": SOURCE_NAME,
        "source_url": SOURCE_URL,
        "source_license": SOURCE_LICENSE,
        "transformation_version": TRANSFORMATION_VERSION,
        "subset_rule": result.quality_stats["subset_rule"],
        "quality_stats": result.quality_stats,
        "sku_catalogue": result.sku_catalogue,
        "orders": result.orders_as_dicts(),
    }
    reports_dir.mkdir(parents=True, exist_ok=True)
    (reports_dir / "observed_orders_subset.json").write_text(
        json.dumps(observed_subset, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    _write_reports(reports_dir, manifest, result, datasets, analyses, output_dir)
    return {
        "stats": result.quality_stats,
        "datasets": {dataset["dataset_id"]: analyses[dataset["dataset_id"]] for dataset in datasets},
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Transform UCI Online Retail (CC BY 4.0) into LogiMind Policy A scenarios."
    )
    parser.add_argument(
        "--raw-xlsx",
        type=Path,
        default=ROOT / "data" / "raw" / "uci_online_retail" / RAW_XLSX_FILENAME,
    )
    parser.add_argument(
        "--raw-zip",
        type=Path,
        default=ROOT / "data" / "raw" / "uci_online_retail" / RAW_ZIP_FILENAME,
    )
    parser.add_argument("--output-dir", type=Path, default=ROOT / "data" / "real_world")
    parser.add_argument(
        "--reports-dir",
        type=Path,
        default=ROOT / "reports" / "real-world-data",
    )
    args = parser.parse_args()
    try:
        summary = run_pipeline(
            raw_xlsx=args.raw_xlsx,
            raw_zip=args.raw_zip if args.raw_zip.is_file() else None,
            output_dir=args.output_dir,
            reports_dir=args.reports_dir,
        )
    except (OSError, ValueError) as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1
    stats = summary["stats"]
    print(
        f"[SUCCESS] selected {stats['selected_orders']} orders / {stats['selected_skus']} SKUs; "
        f"raw rows {stats['raw_rows']:,}; clean rows {stats['clean_rows_total']:,}"
    )
    for dataset_id, analysis in summary["datasets"].items():
        print(
            f"  {dataset_id}: valid={analysis['structural_and_business_valid']} "
            f"oracle={analysis.get('oracle_status')} errors={len(analysis['validation_errors'])}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
