"""CLI pipeline for Olist acquisition verification, transformation, validation.

Usage from repository root:
    python -m logimind.data.real_world.olist_pipeline
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from scripts.validate_dataset import load_json_schema

from .olist import (
    OLIST_ATTRIBUTION,
    OLIST_DOWNLOADED_AT,
    OLIST_FILES,
    OLIST_LICENSE,
    OLIST_MIRROR_URL,
    OLIST_SOURCE_NAME,
    OLIST_SOURCE_URL,
    OLIST_TRANSFORMATION_VERSION,
    TARGET_TOP_SKUS,
    OlistTransformationResult,
    build_all_olist_scenarios,
    transform_olist,
)
from .pipeline import DEFAULT_SCHEMA_PATH, _validate_and_analyze

ROOT = Path(__file__).resolve().parents[4]


def _write_olist_reports(
    reports_dir: Path,
    result: OlistTransformationResult,
    datasets: list[dict[str, Any]],
    analyses: dict[str, dict[str, Any]],
) -> None:
    reports_dir.mkdir(parents=True, exist_ok=True)
    stats = result.quality_stats
    manifest = {
        "dataset_name": OLIST_SOURCE_NAME,
        "source_url": OLIST_SOURCE_URL,
        "mirror_url": OLIST_MIRROR_URL,
        "license": OLIST_LICENSE,
        "attribution": OLIST_ATTRIBUTION,
        "downloaded_at": OLIST_DOWNLOADED_AT,
        "original_filenames": sorted(OLIST_FILES),
        "files": [
            {
                "filename": filename,
                "path": f"data/raw/olist_brazilian_ecommerce/{filename}",
                "sha256": expected["sha256"],
                "size_bytes": expected["size_bytes"],
            }
            for filename, expected in OLIST_FILES.items()
        ],
        "data_period": (
            f"{stats['purchase_timestamp_min']}/{stats['purchase_timestamp_max']} (raw purchase "
            "timestamps, delivered and other statuses)"
        ),
        "selected_data_period": (
            f"{stats['selected_period_start']}/{stats['selected_period_end']}"
        ),
        "storage_note": (
            "Raw CSV files are local under data/raw/ (git-ignored) and not redistributed here. "
            "Canonical derived Olist files under data/real_world/olist/ carry CC BY-NC-SA 4.0 "
            "metadata and attribution."
        ),
        "acquisition_note": (
            "Direct Kaggle download required login/browser limits in this environment; acquired "
            "from the public Hugging Face mirror aviahYadler/Olist_Ecommerce_Dataset. Row counts "
            "match the documented Olist tables (orders 99,441; items 112,650; products 32,951; "
            "sellers 3,095; customers 99,441; category translations 71). SHA-256 hashes are "
            "recorded for the mirror copies; independent verification against Kaggle was not "
            "possible without authenticated access."
        ),
        "known_limitations": [
            "No warehouse/facility inventory snapshots or warehouse order capacity.",
            ("Multi-seller orders exist (1,278) and are excluded from the Policy A allocation "
            "subset because Policy A forbids split allocation."),
            ("Freight_value is an item-level observed BRL charge; whole-order freight is summed "
            "only for single-seller orders."),
            ("Customer/seller city and zip are not exported; only coarse customer/seller state "
            "codes are used for derived route-cost modeling."),
            ("Product weight/dimensions have 2 missing product rows in the raw file; selected "
            "orders with missing weight are counted and handled explicitly."),
        ],
        "manual_download_procedure": (
            "If mirror access is unavailable: sign in to Kaggle legitimately, open "
            f"{OLIST_SOURCE_URL}, download the archive, extract the original CSV files into "
            "data/raw/olist_brazilian_ecommerce/, verify hashes against this manifest if the "
            "original files are used, and rerun `python -m logimind.data.real_world.olist_pipeline`."
        ),
    }
    (reports_dir / "olist_raw_data_manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    manifest_lines = [
        "# Olist Raw Data Manifest",
        "",
        f"- **Dataset:** {manifest['dataset_name']}",
        f"- **Original source:** {manifest['source_url']}",
        f"- **Public mirror used:** {manifest['mirror_url']}",
        f"- **License:** {manifest['license']}",
        f"- **Attribution:** {manifest['attribution']}",
        f"- **Downloaded at:** {manifest['downloaded_at']}",
        f"- **Raw data period:** {manifest['data_period']}",
        f"- **Selected subset period:** {manifest['selected_data_period']}",
        "",
        "## Files acquired locally",
        "",
        "| File | Size (bytes) | SHA-256 |",
        "| :--- | ---: | :--- |",
    ]
    for entry in manifest["files"]:
        manifest_lines.append(
            f"| `{entry['filename']}` | {entry['size_bytes']} | `{entry['sha256']}` |"
        )
    manifest_lines += [
        "",
        "## Acquisition note",
        "",
        manifest["acquisition_note"],
        "",
        "## Known limitations",
        "",
        *[f"- {item}" for item in manifest["known_limitations"]],
        "",
        "## Manual download procedure",
        "",
        manifest["manual_download_procedure"],
        "",
    ]
    (reports_dir / "OLIST_RAW_DATA_MANIFEST.md").write_text(
        "\n".join(manifest_lines),
        encoding="utf-8",
    )

    payload = {
        "transformation_version": OLIST_TRANSFORMATION_VERSION,
        "source": manifest,
        "quality_stats": stats,
        "datasets": [
            {
                "file": f"{dataset['dataset_id']}.json",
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
    (reports_dir / "olist_transformation_stats.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    missing_lines = []
    for filename, counts in stats["missing_values"].items():
        nonzero = {column: count for column, count in counts.items() if count}
        missing_lines.append(
            f"- `{filename}`: {nonzero if nonzero else 'no missing values'}"
        )
    lines = [
        "# Olist Data Quality Report",
        "",
        ("Generated by `python -m logimind.data.real_world.olist_pipeline` from hash-verified "
        "local mirror copies. Olist is a marketplace dataset; sellers are not warehouses."),
        "",
        "## 1. Raw source profile",
        "",
        "| File | Rows | Columns |",
        "| :--- | ---: | ---: |",
    ]
    for filename, count in stats["raw_row_counts"].items():
        lines.append(f"| `{filename}` | {count:,} | {len(stats['headers'][filename])} |")
    lines += [
        "",
        f"- Order status counts: `{stats['order_status_counts']}`.",
        (f"- Raw purchase timestamp range: {stats['purchase_timestamp_min']} to "
        f"{stats['purchase_timestamp_max']}."),
        (f"- Unique orders/products/sellers/customers: {stats['unique_orders']:,} / "
        f"{stats['unique_products']:,} / {stats['unique_sellers']:,} / "
        f"{stats['unique_customers']:,}."),
        (f"- Orders with valid items: {stats['orders_with_valid_items']:,}; single-seller: "
        f"{stats['single_seller_orders']:,}; multi-seller: {stats['multi_seller_orders']:,} "
        f"({stats['multi_seller_pct']}%)."),
        f"- Item validation rejections: `{stats['item_rejections']}`.",
        "",
        "## 2. Missing values",
        "",
        *missing_lines,
        "",
        ("Handling: missing product category becomes `unknown` in SKU names; missing product "
        "weight is counted and treated as unknown (weight factor 1.0 in derived routes); "
        "missing order delivery timestamps are not used for allocation; customer/seller IDs "
        "with missing required fields cannot enter the selected subset."),
        "",
        "## 3. Deterministic subset selection",
        "",
        f"- Rule: {stats['subset_rule']}",
        (f"- Candidate orders after filters: **{stats['candidate_orders_after_filters']}**; "
        f"eligible after top-{TARGET_TOP_SKUS} SKU restriction: "
        f"**{stats['eligible_orders_with_top_skus']}**."),
        (f"- Selected: **{stats['selected_orders']} orders**, **{stats['selected_skus']} SKUs**, "
        f"**{stats['selected_sellers']} sellers**, **{stats['selected_item_rows']} item rows**, "
        f"**{stats['selected_units']} units**."),
        f"- Selected period: {stats['selected_period_start']} to {stats['selected_period_end']}.",
        (f"- Observed freight (BRL): total {stats['selected_freight_brl_total']}, min "
        f"{stats['selected_freight_brl_min']}, median {stats['selected_freight_brl_median']}, "
        f"max {stats['selected_freight_brl_max']}."),
        f"- Observed merchandise value (BRL): {stats['selected_merchandise_brl_total']}.",
        (f"- Observed total product weight (g): {stats['selected_weight_g_total']}; mean order "
        f"weight {stats['selected_mean_order_weight_g']} g; orders missing weight: "
        f"{stats['selected_weight_g_missing_orders']}."),
        (f"- Seller states: {stats['selected_seller_states']}; top customer states: "
        f"{stats['selected_customer_states_top']}."),
        (f"- Observed delivery days (mean actual / estimated): "
        f"{stats['selected_mean_actual_delivery_days']} / "
        f"{stats['selected_mean_estimated_delivery_days']}; delivered-late orders: "
        f"{stats['selected_delivered_late_orders']}."),
        (f"- Derived freight model: {stats['freight_model_pair_count']} state pairs from "
        f"{stats['freight_model_pair_observations']} observed single-seller delivered-2017 "
        "orders (full raw data)."),
        "",
        "## 4. Canonical datasets: validation and feasibility",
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
        lines.append(
            f"| `{dataset['dataset_id']}` | {len(dataset['warehouses'])} | "
            f"{len(dataset['orders'])} | {len(dataset['skus'])} | "
            f"{'PASS' if analysis['structural_and_business_valid'] else 'FAIL'} | "
            f"{necessary_result} | {analysis.get('oracle_status', 'n/a')} |"
        )
    lines += [
        "",
        "## 5. Provenance classification",
        "",
        ("- **Observed:** order IDs, product IDs/categories, seller IDs/states, order-item price, "
        "order-item freight_value, product weight/dimensions, customer state (coarse), "
        "purchase/delivery timestamps."),
        ("- **Derived:** order-SKU quantity as count of order_item rows; whole-order freight as "
        "sum of item freight for single-seller orders; Scenario A minimal stock/capacity; "
        "Scenario B alternative seller route costs, stock/capacity; Scenario D costs/capacity."),
        ("- **Simulated:** Scenario C hidden assignment, inventory, capacity, route availability, "
        "and shipping costs with seed 20261223."),
        ("- **Assumed:** seller_id acts as a fulfillment-node proxy, not a warehouse; no "
        "counterfactual route is treated as observed."),
        "",
    ]
    (reports_dir / "OLIST_DATA_QUALITY_REPORT.md").write_text(
        "\n".join(lines),
        encoding="utf-8",
    )

    subset_payload = {
        "source": OLIST_SOURCE_NAME,
        "source_url": OLIST_SOURCE_URL,
        "mirror_url": OLIST_MIRROR_URL,
        "source_license": OLIST_LICENSE,
        "transformation_version": OLIST_TRANSFORMATION_VERSION,
        "subset_rule": stats["subset_rule"],
        "quality_stats": stats,
        "sku_catalogue": result.sku_catalogue,
        "seller_catalogue": result.seller_catalogue,
        "freight_model": result.freight_model,
        "orders": result.orders,
    }
    (reports_dir / "olist_observed_subset.json").write_text(
        json.dumps(subset_payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def run_olist_pipeline(
    raw_dir: Path,
    output_dir: Path,
    reports_dir: Path,
    schema_path: Path = DEFAULT_SCHEMA_PATH,
) -> dict[str, Any]:
    result = transform_olist(raw_dir)
    datasets = build_all_olist_scenarios(result)
    schema = load_json_schema(schema_path)
    analyses: dict[str, dict[str, Any]] = {}
    output_dir.mkdir(parents=True, exist_ok=True)
    for dataset in datasets:
        analyses[dataset["dataset_id"]] = _validate_and_analyze(dataset, schema)
        (output_dir / f"{dataset['dataset_id']}.json").write_text(
            json.dumps(dataset, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
    _write_olist_reports(reports_dir, result, datasets, analyses)
    return {
        "stats": result.quality_stats,
        "datasets": {dataset["dataset_id"]: analyses[dataset["dataset_id"]] for dataset in datasets},
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Transform Olist CSVs into LogiMind Policy A scenarios."
    )
    parser.add_argument(
        "--raw-dir",
        type=Path,
        default=ROOT / "data" / "raw" / "olist_brazilian_ecommerce",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=ROOT / "data" / "real_world" / "olist",
    )
    parser.add_argument(
        "--reports-dir",
        type=Path,
        default=ROOT / "reports" / "real-world-data",
    )
    args = parser.parse_args()
    try:
        summary = run_olist_pipeline(args.raw_dir, args.output_dir, args.reports_dir)
    except (OSError, ValueError) as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1
    stats = summary["stats"]
    print(
        f"[SUCCESS] Olist selected {stats['selected_orders']} orders / "
        f"{stats['selected_skus']} SKUs / {stats['selected_sellers']} sellers; "
        f"multi-seller excluded {stats['multi_seller_orders']}"
    )
    for dataset_id, analysis in summary["datasets"].items():
        print(
            f"  {dataset_id}: valid={analysis['structural_and_business_valid']} "
            f"oracle={analysis.get('oracle_status')} errors={len(analysis['validation_errors'])}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
