"""Tests for real-world UCI Online Retail transformation and canonical scenarios."""

from __future__ import annotations

import copy
import hashlib
import json
import unittest
from datetime import datetime
from pathlib import Path

from logimind.algorithms import optimize
from logimind.algorithms.result import verify
from logimind.data.real_world.scenarios import (
    SCENARIO_IDS,
    build_derived_dataset,
    build_observed_dataset,
    build_simulated_dataset,
)
from logimind.data.real_world.transformer import (
    EXCEL_EPOCH,
    RAW_XLSX_SHA256,
    RAW_ZIP_SHA256,
    SelectionConfig,
    build_transformation_result,
    clean_source_rows,
    excel_serial_to_datetime,
    normalize_order_id,
    normalize_sku_id,
)
from scripts.check_feasibility import FeasibilityStatus, check_dataset_feasibility
from scripts.validate_dataset import load_json_schema, validate_dataset_data

REPO_ROOT = Path(__file__).resolve().parents[2]
REAL_WORLD_DIR = REPO_ROOT / "data" / "real_world"
REPORTS_DIR = REPO_ROOT / "reports" / "real-world-data"
RAW_DIR = REPO_ROOT / "data" / "raw" / "uci_online_retail"
SCHEMA_PATH = REPO_ROOT / "data" / "schema" / "dataset.schema.json"


def _serial(dt: datetime) -> str:
    return str((dt - EXCEL_EPOCH).total_seconds() / 86400.0)


def _source_row(
    invoice: str,
    stock: str,
    description: str | None,
    quantity: str,
    dt: datetime,
    price: str,
    customer: str | None,
    country: str | None,
) -> dict[str, str | None]:
    return {
        "InvoiceNo": invoice,
        "StockCode": stock,
        "Description": description,
        "Quantity": quantity,
        "InvoiceDate": _serial(dt),
        "UnitPrice": price,
        "CustomerID": customer,
        "Country": country,
    }


class RealWorldTransformationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.schema = load_json_schema(SCHEMA_PATH)

    def _assert_no_customer_keys(self, value: object) -> None:
        if isinstance(value, dict):
            for key, item in value.items():
                self.assertNotIn(key.lower(), {"customerid", "customer_id"})
                self._assert_no_customer_keys(item)
        elif isinstance(value, list):
            for item in value:
                self._assert_no_customer_keys(item)

    def test_raw_manifest_hashes_and_license(self) -> None:
        manifest = json.loads((REPORTS_DIR / "raw_data_manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["license"], "CC BY 4.0 (Creative Commons Attribution 4.0 International)")
        self.assertIn("UCI Machine Learning Repository", manifest["attribution"])
        files = {entry["filename"]: entry for entry in manifest["files"]}
        self.assertEqual(files["Online Retail.xlsx"]["sha256"], RAW_XLSX_SHA256)
        if "online+retail.zip" in files:
            self.assertEqual(files["online+retail.zip"]["sha256"], RAW_ZIP_SHA256)

    def test_raw_source_integrity_when_raw_files_are_present(self) -> None:
        xlsx = RAW_DIR / "Online Retail.xlsx"
        raw_zip = RAW_DIR / "online+retail.zip"
        if not xlsx.is_file():
            self.skipTest("Raw UCI workbook not present locally (stored under git-ignored data/raw).")
        digest = hashlib.sha256()
        with xlsx.open("rb") as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(chunk)
        self.assertEqual(digest.hexdigest(), RAW_XLSX_SHA256)
        if raw_zip.is_file():
            self.assertEqual(hashlib.sha256(raw_zip.read_bytes()).hexdigest(), RAW_ZIP_SHA256)

    def test_excel_serial_and_identifier_normalization(self) -> None:
        self.assertEqual(excel_serial_to_datetime(_serial(datetime(2011, 11, 15, 10, 30))),
                         datetime(2011, 11, 15, 10, 30))
        self.assertEqual(normalize_order_id(" 536365 "), "INV-536365")
        self.assertEqual(normalize_sku_id("85123a"), "OR-85123A")

    def test_cleaning_filters_invalid_rows_and_aggregates_duplicates(self) -> None:
        dt = datetime(2011, 11, 15, 10, 0)
        rows = [
            _source_row("100001", "12345", "Widget", "2", dt, "3.50", "17850", "United Kingdom"),
            _source_row("100001", "12345", "Widget", "1", dt, "3.50", None, "United Kingdom"),
            _source_row("C100002", "12345", "Cancelled", "-5", dt, "3.50", "17850", "United Kingdom"),
            _source_row("100003", "12345", "Negative", "-1", dt, "3.50", "17850", "United Kingdom"),
            _source_row("100004", "POST", "Postage", "1", dt, "5.00", "17850", "United Kingdom"),
            _source_row("100005", "54321", None, "1", dt, "0.00", "17850", "United Kingdom"),
            _source_row("100006", "54321", None, "1", dt, "2.00", "17850", "United Kingdom"),
            _source_row("100007", "54321", "No date", "1", dt, "2.00", "17850", "United Kingdom"),
        ]
        rows[-1]["InvoiceDate"] = None
        config = SelectionConfig(
            window_start=datetime(2011, 11, 1),
            window_end=datetime(2011, 12, 1),
            top_skus=10,
            max_orders=10,
        )
        window_lines, stats = clean_source_rows(rows, config)
        result = build_transformation_result(window_lines, stats, config)

        self.assertEqual(stats["line_rejections"]["cancellation_invoice"], 1)
        self.assertEqual(stats["line_rejections"]["non_positive_quantity"], 1)
        self.assertEqual(stats["line_rejections"]["non_product_stock_code"], 1)
        self.assertEqual(stats["line_rejections"]["non_positive_unit_price"], 1)
        self.assertEqual(stats["line_rejections"]["missing_core_field"], 1)
        self.assertEqual(stats["missing_customer_id_rows_total"], 1)
        self.assertEqual(stats["duplicate_order_sku_extra_rows_in_window"], 1)
        self.assertEqual(stats["missing_description_clean_rows_total"], 1)

        orders = {order.order_id: order for order in result.orders}
        self.assertEqual(orders["INV-100001"].items, {"OR-12345": 3})
        self.assertEqual(orders["INV-100006"].items, {"OR-54321": 1})
        self.assertEqual(result.sku_catalogue["OR-12345"], "Widget")
        self.assertEqual(result.sku_catalogue["OR-54321"], "Product 54321")
        serialized = json.dumps(result.orders_as_dicts())
        self.assertNotIn("CustomerID", serialized)
        self.assertNotIn("17850", serialized)

    def test_duplicate_order_ids_rejected_by_scenario_builders(self) -> None:
        order = {
            "order_id": "INV-DUP",
            "source_invoice_no": "DUP",
            "items": {"OR-12345": 1},
            "order_datetime": "2011-11-15T10:00:00",
            "merchandise_value_gbp": 3.5,
            "total_quantity": 1,
            "sku_count": 1,
        }
        skus = {"OR-12345": "Widget"}
        for builder in (build_observed_dataset, build_derived_dataset, build_simulated_dataset):
            with self.assertRaises(ValueError):
                builder([order, dict(order)], skus, "duplicate test")

    def test_provenance_metadata_is_backward_compatible(self) -> None:
        sample = json.loads(
            (REPO_ROOT / "data" / "samples" / "sample_small.json").read_text(encoding="utf-8")
        )
        self.assertTrue(validate_dataset_data(sample, self.schema)[0])

        enriched = copy.deepcopy(sample)
        enriched["metadata"].update({
            "source": "UCI Online Retail",
            "source_url": "https://archive.ics.uci.edu/dataset/352/online+retail",
            "source_license": "CC BY 4.0",
            "downloaded_at": "2026-12-22",
            "data_period": "2011-11-01/2011-11-30",
            "is_synthetic": False,
            "is_derived": False,
            "transformation_version": "1.0.0",
            "inventory_snapshot_at": None,
            "currency": "GBP",
            "unit_system": "integer product units",
            "scenario_type": "observed_data_subset",
            "assumptions": ["example assumption"],
            "limitations": ["example limitation"],
            "subset_rule": "example rule",
            "field_provenance": {
                "observed": ["orders[].items"],
                "derived": [],
                "simulated": [],
                "assumed": ["warehouses[]"],
            },
        })
        valid, errors = validate_dataset_data(enriched, self.schema)
        self.assertTrue(valid, errors)
        self.assertEqual(enriched["schema_version"], "1.0")

        bad = copy.deepcopy(enriched)
        bad["metadata"]["unexpected_field"] = "rejected"
        self.assertFalse(validate_dataset_data(bad, self.schema)[0])

    def test_committed_real_world_datasets_validate_and_preserve_provenance(self) -> None:
        required_metadata = {
            "source",
            "source_url",
            "source_license",
            "downloaded_at",
            "data_period",
            "is_synthetic",
            "is_derived",
            "transformation_version",
            "inventory_snapshot_at",
            "currency",
            "unit_system",
            "assumptions",
            "limitations",
            "field_provenance",
        }
        for scenario_key, dataset_id in SCENARIO_IDS.items():
            path = REAL_WORLD_DIR / f"{dataset_id}.json"
            self.assertTrue(path.is_file(), f"Missing generated dataset: {path}")
            raw_text = path.read_text(encoding="utf-8")
            dataset = json.loads(raw_text)
            self._assert_no_customer_keys(dataset)
            valid, errors = validate_dataset_data(dataset, self.schema)
            self.assertTrue(valid, f"{dataset_id}: {errors}")
            self.assertEqual(dataset["schema_version"], "1.0")
            self.assertEqual(dataset["policy"], "A")
            metadata = dataset["metadata"]
            self.assertTrue(required_metadata.issubset(metadata.keys()))
            self.assertEqual(metadata["source"], "UCI Online Retail")
            self.assertIn("CC BY 4.0", metadata["source_license"])
            self.assertEqual(metadata["currency"], "GBP")
            self.assertEqual(metadata["transformation_version"], "1.0.0")
            self.assertEqual(set(metadata["field_provenance"]),
                             {"observed", "derived", "simulated", "assumed"})
            if scenario_key == "observed":
                self.assertFalse(metadata["is_synthetic"])
                self.assertFalse(metadata["is_derived"])
            elif scenario_key == "derived":
                self.assertFalse(metadata["is_synthetic"])
                self.assertTrue(metadata["is_derived"])
            else:
                self.assertTrue(metadata["is_synthetic"])
                self.assertTrue(metadata["is_derived"])
            for order in dataset["orders"]:
                self.assertTrue(order["shipping_costs"])
                for cost in order["shipping_costs"].values():
                    self.assertGreaterEqual(cost, 0.0)

    def test_real_world_dataset_business_rule_failures_are_rejected(self) -> None:
        dataset = json.loads(
            (REAL_WORLD_DIR / f"{SCENARIO_IDS['observed']}.json").read_text(encoding="utf-8")
        )
        cases = []
        bad_sku = copy.deepcopy(dataset)
        order = next(iter(bad_sku["orders"]))
        order["items"]["OR-UNKNOWN"] = 1
        cases.append(bad_sku)

        negative_qty = copy.deepcopy(dataset)
        order = next(iter(negative_qty["orders"]))
        sku_id = next(iter(order["items"]))
        order["items"][sku_id] = -2
        cases.append(negative_qty)

        missing_inventory = copy.deepcopy(dataset)
        warehouse = next(iter(missing_inventory["warehouses"]))
        del warehouse["inventory"][next(iter(warehouse["inventory"]))]
        cases.append(missing_inventory)

        bad_route = copy.deepcopy(dataset)
        order = next(iter(bad_route["orders"]))
        order["shipping_costs"]["WH-UNKNOWN"] = 1.0
        cases.append(bad_route)

        duplicate_order = copy.deepcopy(dataset)
        duplicate_order["orders"].append(copy.deepcopy(duplicate_order["orders"][0]))
        cases.append(duplicate_order)

        for mutated in cases:
            valid, errors = validate_dataset_data(mutated, self.schema)
            self.assertFalse(valid)
            self.assertTrue(errors)

    def test_missing_shipping_route_is_valid_and_blocks_assignment(self) -> None:
        dataset = json.loads(
            (REAL_WORLD_DIR / f"{SCENARIO_IDS['infeasible']}.json").read_text(encoding="utf-8")
        )
        valid, errors = validate_dataset_data(dataset, self.schema)
        self.assertTrue(valid, errors)
        mutated = copy.deepcopy(dataset)
        for order in mutated["orders"]:
            order["shipping_costs"] = {}
        self.assertTrue(validate_dataset_data(mutated, self.schema)[0])
        run = optimize(mutated, "MILP", time_limit_seconds=5)
        self.assertEqual(run["status"], "INFEASIBLE")

    def test_scenario_feasibility_and_solver_invariants(self) -> None:
        observed = json.loads(
            (REAL_WORLD_DIR / f"{SCENARIO_IDS['observed']}.json").read_text(encoding="utf-8")
        )
        oracle = check_dataset_feasibility(observed, max_states=50_000)
        self.assertEqual(oracle.status, FeasibilityStatus.FEASIBLE)

        infeasible = json.loads(
            (REAL_WORLD_DIR / f"{SCENARIO_IDS['infeasible']}.json").read_text(encoding="utf-8")
        )
        oracle_infeasible = check_dataset_feasibility(infeasible, max_states=50_000)
        self.assertEqual(oracle_infeasible.status, FeasibilityStatus.INFEASIBLE)

        derived = json.loads(
            (REAL_WORLD_DIR / f"{SCENARIO_IDS['derived']}.json").read_text(encoding="utf-8")
        )
        baseline = optimize(derived, "BASELINE", time_limit_seconds=30)
        milp = optimize(derived, "MILP", time_limit_seconds=30)
        self.assertEqual(baseline["status"], "NO_SOLUTION_FOUND")
        self.assertEqual(baseline["termination_reason"], "BASELINE_FAILED")
        self.assertIsNone(baseline["summary"]["shipping_cost"])
        self.assertEqual(milp["status"], "OPTIMAL")
        self.assertEqual(milp["summary"]["assigned_orders"], len(derived["orders"]))
        assignment = {item["order_id"]: item["warehouse_id"] for item in milp["allocations"]}
        self.assertEqual(len(assignment), len(derived["orders"]))
        allocations, cost, _, _ = verify(derived, assignment)
        self.assertEqual(len(allocations), len(derived["orders"]))
        self.assertAlmostEqual(cost, milp["summary"]["shipping_cost"], places=6)
        for allocation in milp["allocations"]:
            order = next(o for o in derived["orders"] if o["order_id"] == allocation["order_id"])
            self.assertIn(allocation["warehouse_id"], order["shipping_costs"])

        infeasible_milp = optimize(infeasible, "MILP", time_limit_seconds=5)
        self.assertEqual(infeasible_milp["status"], "INFEASIBLE")
        self.assertIsNone(infeasible_milp["summary"]["shipping_cost"])
        infeasible_baseline = optimize(infeasible, "BASELINE", time_limit_seconds=5)
        self.assertEqual(infeasible_baseline["status"], "NO_SOLUTION_FOUND")

        timed = optimize(derived, "MILP", time_limit_seconds=0.000001)
        self.assertIn(timed["status"], ("OPTIMAL", "FEASIBLE", "NO_SOLUTION_FOUND"))
        if timed["status"] in ("OPTIMAL", "FEASIBLE"):
            self.assertEqual(timed["summary"]["assigned_orders"], len(derived["orders"]))
        else:
            self.assertIsNone(timed["summary"]["shipping_cost"])

    def test_experiment_results_are_reproducible_artifacts(self) -> None:
        results = json.loads((REPORTS_DIR / "experiment_results.json").read_text(encoding="utf-8"))
        self.assertEqual(results["methodology"]["policy"], "A")
        self.assertEqual(results["methodology"]["solver"], "SciPy milp / HiGHS")
        scenario_ids = [block["dataset_id"] for block in results["scenarios"]]
        self.assertEqual(scenario_ids, list(SCENARIO_IDS.values()))
        for block in results["scenarios"]:
            baseline = block["baseline"]
            milp = block["milp"]
            self.assertEqual(baseline["repeats"], results["methodology"]["repeats"])
            self.assertEqual(milp["repeats"], results["methodology"]["repeats"])
            if milp["status"] == "OPTIMAL":
                self.assertTrue(milp["independent_verification"].startswith("PASSED"))
                self.assertEqual(milp["unassigned_orders"], 0)
            comparison = block["comparison"]
            if comparison["cost_savings_pct"] is not None:
                self.assertTrue(comparison["comparable"])
                self.assertTrue(baseline["complete_feasible"] and milp["complete_feasible"])
            if not (baseline["complete_feasible"] and milp["complete_feasible"]):
                self.assertIsNone(comparison["cost_savings_pct"])


if __name__ == "__main__":
    unittest.main()


def _write_minimal_xlsx(path: Path) -> None:
    """Create a minimal two-worksheet-entry XLSX readable by xlsx_reader."""
    import zipfile
    from xml.sax.saxutils import escape

    headers = [
        "InvoiceNo",
        "StockCode",
        "Description",
        "Quantity",
        "InvoiceDate",
        "UnitPrice",
        "CustomerID",
        "Country",
    ]
    rows = [
        ["100001", "12345", "Widget", "2", _serial(datetime(2011, 11, 15, 10)), "3.50", "1", "United Kingdom"],
        ["100001", "12345", "Widget", "1", _serial(datetime(2011, 11, 15, 10)), "3.50", None, "United Kingdom"],
        ["100002", "12345", "Widget", "1", _serial(datetime(2011, 11, 16, 11)), "3.50", "2", "United Kingdom"],
        ["100003", "54321", "Gadget", "1", _serial(datetime(2011, 11, 17, 12)), "4.00", "3", "France"],
        ["100004", "12345", "Widget", "1", _serial(datetime(2011, 11, 18, 13)), "3.50", "4", "United Kingdom"],
        ["100004", "54321", "Gadget", "1", _serial(datetime(2011, 11, 18, 13)), "4.00", "4", "United Kingdom"],
        ["C100005", "12345", "Cancelled", "-1", _serial(datetime(2011, 11, 19, 14)), "3.50", "5", "United Kingdom"],
    ]
    strings = list(headers)
    for row in rows:
        for value in row:
            if (
                isinstance(value, str)
                and not value.replace(".", "", 1).lstrip("-").isdigit()
                and value not in strings
            ):
                strings.append(value)

    shared = "".join(f"<si><t>{escape(text)}</t></si>" for text in strings)
    string_index = {text: index for index, text in enumerate(strings)}
    all_rows = [headers, *rows]
    xml_rows = []
    for row_number, row in enumerate(all_rows, start=1):
        cells = []
        for col_index, value in enumerate(row):
            column = chr(ord("A") + col_index)
            ref = f"{column}{row_number}"
            if value is None:
                continue
            if row_number == 1 or (isinstance(value, str) and value in string_index):
                cells.append(f'<c r="{ref}" t="s"><v>{string_index[value]}</v></c>')
            else:
                cells.append(f'<c r="{ref}"><v>{value}</v></c>')
        xml_rows.append(f'<row r="{row_number}">' + "".join(cells) + "</row>")

    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr(
            "xl/sharedStrings.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            + shared
            + "</sst>",
        )
        archive.writestr(
            "xl/worksheets/sheet1.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            "<sheetData>"
            + "".join(xml_rows)
            + "</sheetData></worksheet>",
        )


class RealWorldPipelineExecutionTests(unittest.TestCase):
    def test_full_pipeline_and_experiment_on_minimal_local_workbook(self) -> None:
        import hashlib
        import tempfile
        from unittest.mock import patch

        from logimind.data.real_world.experiment import run_experiments
        from logimind.data.real_world.pipeline import run_pipeline

        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            raw_xlsx = root / "synthetic-test.xlsx"
            _write_minimal_xlsx(raw_xlsx)
            digest = hashlib.sha256(raw_xlsx.read_bytes()).hexdigest()
            output_dir = root / "data"
            reports_dir = root / "reports"
            with (
                patch("logimind.data.real_world.pipeline.RAW_XLSX_SHA256", digest),
                patch("logimind.data.real_world.pipeline.RAW_ZIP_SHA256", "unused-zip-hash"),
            ):
                summary = run_pipeline(raw_xlsx, None, output_dir, reports_dir)

            self.assertEqual(summary["stats"]["selected_orders"], 4)
            self.assertEqual(summary["stats"]["selected_skus"], 2)
            for dataset_id, analysis in summary["datasets"].items():
                self.assertTrue(analysis["structural_and_business_valid"], dataset_id)
            self.assertEqual(
                summary["datasets"]["real_online_retail_infeasible"]["oracle_status"],
                "INFEASIBLE",
            )
            self.assertTrue((output_dir / "real_online_retail_derived.json").is_file())
            self.assertTrue((reports_dir / "observed_orders_subset.json").is_file())
            self.assertTrue((reports_dir / "DATA_QUALITY_REPORT.md").is_file())
            self.assertTrue((reports_dir / "RAW_DATA_MANIFEST.md").is_file())
            self.assertTrue((reports_dir / "raw_data_manifest.json").is_file())
            self.assertTrue((reports_dir / "transformation_stats.json").is_file())

            results = run_experiments(output_dir, reports_dir, repeats=1, time_limit=5.0)
            self.assertEqual(len(results["scenarios"]), 4)
            self.assertIn("dataset_size", results["sensitivity"])
            self.assertTrue((reports_dir / "EXPERIMENT_RESULTS.md").is_file())
            self.assertTrue((reports_dir / "experiment_results.json").is_file())

            with (
                patch("logimind.data.real_world.pipeline.RAW_XLSX_SHA256", "wrong"),
                self.assertRaises(ValueError),
            ):
                run_pipeline(raw_xlsx, None, output_dir, reports_dir)
