"""Tests for Olist real-data transformation, scenarios, and experiments."""

from __future__ import annotations

import csv
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from logimind.algorithms import optimize
from logimind.algorithms.result import verify
from logimind.data.real_world.olist import (
    OLIST_FILES,
    OLIST_SCENARIO_IDS,
    TARGET_SELLERS,
    transform_olist,
    verify_olist_raw_integrity,
)
from scripts.check_feasibility import FeasibilityStatus, check_dataset_feasibility
from scripts.validate_dataset import load_json_schema, validate_dataset_data

REPO_ROOT = Path(__file__).resolve().parents[2]
OLIST_DIR = REPO_ROOT / "data" / "real_world" / "olist"
SCHEMA_PATH = REPO_ROOT / "data" / "schema" / "dataset.schema.json"


def _assert_no_customer_fields(testcase: unittest.TestCase, value: object) -> None:
    forbidden = {
        "customerid",
        "customer_id",
        "customer_unique_id",
        "customer_zip_code_prefix",
        "customer_city",
    }
    if isinstance(value, dict):
        for key, item in value.items():
            testcase.assertNotIn(key.lower(), forbidden)
            _assert_no_customer_fields(testcase, item)
    elif isinstance(value, list):
        for item in value:
            _assert_no_customer_fields(testcase, item)


def _write_synthetic_csvs(raw_dir: Path) -> None:
    raw_dir.mkdir(parents=True, exist_ok=True)
    orders = [
        ["order_id", "customer_id", "order_status", "order_purchase_timestamp",
         "order_approved_at", "order_delivered_carrier_date", "order_delivered_customer_date",
         "order_estimated_delivery_date"],
        ["o1", "c1", "delivered", "2017-03-01 10:00:00", "", "2017-03-03 10:00:00",
         "2017-03-10 10:00:00", "2017-03-15 00:00:00"],
        ["o2", "c2", "delivered", "2017-03-02 10:00:00", "", "2017-03-04 10:00:00",
         "2017-03-11 10:00:00", "2017-03-16 00:00:00"],
        ["o3", "c3", "delivered", "2017-03-03 10:00:00", "", "2017-03-05 10:00:00",
         "2017-03-12 10:00:00", "2017-03-17 00:00:00"],
        ["o4", "c4", "delivered", "2017-03-04 10:00:00", "", "2017-03-06 10:00:00",
         "2017-03-13 10:00:00", "2017-03-18 00:00:00"],
        ["o5", "c5", "delivered", "2017-03-05 10:00:00", "", "2017-03-07 10:00:00",
         "2017-03-14 10:00:00", "2017-03-19 00:00:00"],
        ["o6", "c6", "delivered", "2017-03-06 10:00:00", "", "2017-03-08 10:00:00",
         "2017-03-15 10:00:00", "2017-03-20 00:00:00"],
        ["o7", "c7", "canceled", "2017-03-07 10:00:00", "", "", "", ""],
    ]
    items = [
        ["order_id", "order_item_id", "product_id", "seller_id", "shipping_limit_date",
         "price", "freight_value"],
        ["o1", "1", "p1", TARGET_SELLERS[0], "2017-03-02 10:00:00", "50.00", "12.00"],
        ["o2", "1", "p1", TARGET_SELLERS[1], "2017-03-03 10:00:00", "40.00", "10.00"],
        ["o3", "1", "p2", TARGET_SELLERS[2], "2017-03-04 10:00:00", "30.00", "8.00"],
        ["o4", "1", "p2", TARGET_SELLERS[3], "2017-03-05 10:00:00", "20.00", "9.00"],
        ["o5", "1", "p1", TARGET_SELLERS[0], "2017-03-06 10:00:00", "50.00", "11.00"],
        ["o5", "2", "p2", TARGET_SELLERS[0], "2017-03-06 10:00:00", "30.00", "7.00"],
        ["o6", "1", "p3", TARGET_SELLERS[1], "2017-03-07 10:00:00", "25.00", "6.00"],
        ["o7", "1", "p1", TARGET_SELLERS[0], "2017-03-08 10:00:00", "50.00", "12.00"],
    ]
    products = [
        ["product_id", "product_category_name", "product_name_lenght",
         "product_description_lenght", "product_photos_qty", "product_weight_g",
         "product_length_cm", "product_height_cm", "product_width_cm"],
        ["p1", "cat_a", "10", "20", "1", "1000", "20", "10", "15"],
        ["p2", "cat_b", "10", "20", "1", "2000", "30", "20", "20"],
        ["p3", "", "10", "20", "1", "500", "10", "10", "10"],
    ]
    sellers = [
        ["seller_id", "seller_zip_code_prefix", "seller_city", "seller_state"],
    ]
    for index, seller_id in enumerate(TARGET_SELLERS):
        sellers.append([seller_id, f"0100{index}", f"city{index}", ["SP", "RJ", "MG", "RS"][index]])
    customers = [
        ["customer_id", "customer_unique_id", "customer_zip_code_prefix", "customer_city",
         "customer_state"],
    ]
    for index in range(1, 8):
        customers.append([f"c{index}", f"u{index}", "01000", "custcity", ["SP", "RJ", "MG", "RS"][(index - 1) % 4]])
    translations = [
        ["product_category_name", "product_category_name_english"],
        ["cat_a", "category_a"],
        ["cat_b", "category_b"],
    ]
    files = {
        "olist_orders_dataset.csv": orders,
        "olist_order_items_dataset.csv": items,
        "olist_products_dataset.csv": products,
        "olist_sellers_dataset.csv": sellers,
        "olist_customers_dataset.csv": customers,
        "product_category_name_translation.csv": translations,
    }
    for filename, rows in files.items():
        with (raw_dir / filename).open("w", encoding="utf-8", newline="") as handle:
            csv.writer(handle).writerows(rows)


def _patched_olist_files(raw_dir: Path) -> dict[str, dict[str, object]]:
    patched = {}
    for filename in OLIST_FILES:
        path = raw_dir / filename
        patched[filename] = {
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "size_bytes": path.stat().st_size,
        }
    return patched


class OlistCommittedDatasetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.schema = load_json_schema(SCHEMA_PATH)

    def test_committed_olist_datasets_validate_and_preserve_provenance(self) -> None:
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
        for scenario_key, dataset_id in OLIST_SCENARIO_IDS.items():
            path = OLIST_DIR / f"{dataset_id}.json"
            self.assertTrue(path.is_file(), f"Missing Olist dataset: {path}")
            dataset = json.loads(path.read_text(encoding="utf-8"))
            valid, errors = validate_dataset_data(dataset, self.schema)
            self.assertTrue(valid, f"{dataset_id}: {errors}")
            self.assertEqual(dataset["schema_version"], "1.0")
            self.assertEqual(dataset["policy"], "A")
            metadata = dataset["metadata"]
            self.assertTrue(required_metadata.issubset(metadata.keys()))
            self.assertIn("Olist", metadata["source"])
            self.assertIn("CC BY-NC-SA 4.0", metadata["source_license"])
            self.assertEqual(metadata["currency"], "BRL")
            self.assertEqual(metadata["transformation_version"], "1.0.0")
            self.assertEqual(
                set(metadata["field_provenance"]),
                {"observed", "derived", "simulated", "assumed"},
            )
            _assert_no_customer_fields(self, dataset)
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
                self.assertTrue(order["order_id"].startswith("OL-"))
                self.assertTrue(order["shipping_costs"])
                self.assertGreaterEqual(min(order["shipping_costs"].values()), 0.0)
            for warehouse in dataset["warehouses"]:
                self.assertTrue(warehouse["warehouse_id"].startswith("OL-SELLER-"))

    def test_olist_observed_has_single_actual_route_and_positive_observed_freight(self) -> None:
        dataset = json.loads(
            (OLIST_DIR / f"{OLIST_SCENARIO_IDS['observed']}.json").read_text(encoding="utf-8")
        )
        for order in dataset["orders"]:
            self.assertEqual(len(order["shipping_costs"]), 1)
            cost = next(iter(order["shipping_costs"].values()))
            self.assertGreater(cost, 0.0)

    def test_olist_solver_invariants_and_infeasibility(self) -> None:
        observed = json.loads(
            (OLIST_DIR / f"{OLIST_SCENARIO_IDS['observed']}.json").read_text(encoding="utf-8")
        )
        oracle = check_dataset_feasibility(observed, max_states=50_000)
        self.assertEqual(oracle.status, FeasibilityStatus.FEASIBLE)

        derived = json.loads(
            (OLIST_DIR / f"{OLIST_SCENARIO_IDS['derived']}.json").read_text(encoding="utf-8")
        )
        baseline = optimize(derived, "BASELINE", time_limit_seconds=30)
        milp = optimize(derived, "MILP", time_limit_seconds=30)
        self.assertNotEqual(baseline["status"], "ERROR")
        self.assertEqual(milp["status"], "OPTIMAL")
        self.assertEqual(milp["summary"]["assigned_orders"], len(derived["orders"]))
        assignment = {
            item["order_id"]: item["warehouse_id"] for item in milp["allocations"]
        }
        allocations, cost, _, _ = verify(derived, assignment)
        self.assertEqual(len(allocations), len(derived["orders"]))
        self.assertAlmostEqual(cost, milp["summary"]["shipping_cost"], places=6)

        infeasible = json.loads(
            (OLIST_DIR / f"{OLIST_SCENARIO_IDS['infeasible']}.json").read_text(encoding="utf-8")
        )
        oracle_infeasible = check_dataset_feasibility(infeasible, max_states=50_000)
        self.assertEqual(oracle_infeasible.status, FeasibilityStatus.INFEASIBLE)
        milp_infeasible = optimize(infeasible, "MILP", time_limit_seconds=5)
        self.assertEqual(milp_infeasible["status"], "INFEASIBLE")
        self.assertIsNone(milp_infeasible["summary"]["shipping_cost"])

    def test_olist_experiment_artifacts_exist(self) -> None:
        reports_dir = REPO_ROOT / "reports" / "real-world-data"
        results = json.loads(
            (reports_dir / "olist_experiment_results.json").read_text(encoding="utf-8")
        )
        self.assertEqual(results["methodology"]["policy"], "A")
        self.assertEqual(
            [block["dataset_id"] for block in results["scenarios"]],
            list(OLIST_SCENARIO_IDS.values()),
        )
        for block in results["scenarios"]:
            comparison = block["comparison"]
            if not (
                block["baseline"]["complete_feasible"] and block["milp"]["complete_feasible"]
            ):
                self.assertIsNone(comparison["cost_savings_pct"])
            if block["milp"]["status"] == "OPTIMAL":
                self.assertTrue(block["milp"]["independent_verification"].startswith("PASSED"))


class OlistSyntheticPipelineTests(unittest.TestCase):
    def test_pipeline_and_experiment_execute_on_synthetic_csv_fixture(self) -> None:
        from logimind.data.real_world import olist as olist_module
        from logimind.data.real_world import olist_pipeline as pipeline_module
        from logimind.data.real_world.olist_experiment import run_olist_experiments
        from logimind.data.real_world.olist_pipeline import run_olist_pipeline

        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            raw_dir = root / "raw"
            output_dir = root / "data"
            reports_dir = root / "reports"
            _write_synthetic_csvs(raw_dir)
            patched = _patched_olist_files(raw_dir)
            with (
                patch.object(olist_module, "OLIST_FILES", patched),
                patch.object(pipeline_module, "OLIST_FILES", patched),
            ):
                summary = run_olist_pipeline(raw_dir, output_dir, reports_dir)
                self.assertEqual(summary["stats"]["selected_orders"], 6)
                self.assertEqual(summary["stats"]["selected_sellers"], 4)
                self.assertEqual(summary["stats"]["multi_seller_orders"], 0)
                for dataset_id, analysis in summary["datasets"].items():
                    self.assertTrue(analysis["structural_and_business_valid"], dataset_id)
                self.assertEqual(
                    summary["datasets"][OLIST_SCENARIO_IDS["infeasible"]]["oracle_status"],
                    "INFEASIBLE",
                )
                for filename in (
                    "olist_raw_data_manifest.json",
                    "OLIST_RAW_DATA_MANIFEST.md",
                    "OLIST_DATA_QUALITY_REPORT.md",
                    "olist_transformation_stats.json",
                    "olist_observed_subset.json",
                ):
                    self.assertTrue((reports_dir / filename).is_file(), filename)
                results = run_olist_experiments(
                    output_dir, reports_dir, repeats=1, time_limit=5.0
                )
                self.assertEqual(len(results["scenarios"]), 4)
                self.assertTrue((reports_dir / "OLIST_EXPERIMENT_RESULTS.md").is_file())
                self.assertTrue((reports_dir / "olist_experiment_results.json").is_file())

                wrong = {filename: dict(entry) for filename, entry in patched.items()}
                wrong[next(iter(wrong))]["sha256"] = "wrong"
                with (
                    patch.object(olist_module, "OLIST_FILES", wrong),
                    self.assertRaises(ValueError),
                ):
                    verify_olist_raw_integrity(raw_dir)

    def test_transform_olist_selection_is_deterministic(self) -> None:
        from logimind.data.real_world import olist as olist_module

        with tempfile.TemporaryDirectory() as temp_dir:
            raw_dir = Path(temp_dir)
            _write_synthetic_csvs(raw_dir)
            patched = _patched_olist_files(raw_dir)
            with patch.object(olist_module, "OLIST_FILES", patched):
                first = transform_olist(raw_dir)
                second = transform_olist(raw_dir)
            self.assertEqual(first.orders, second.orders)
            self.assertEqual(first.sku_catalogue, second.sku_catalogue)
            self.assertEqual(first.freight_model, second.freight_model)


if __name__ == "__main__":
    unittest.main()
