"""API and SQLite persistence tests using transformed real-world datasets."""

from __future__ import annotations

import copy
import gc
import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

HAS_FASTAPI = importlib.util.find_spec("fastapi") is not None

if HAS_FASTAPI:
    from fastapi.testclient import TestClient

    from logimind.backend.config import DATA_REAL_WORLD_DIRS, DATA_SAMPLES_DIR
    from logimind.backend.db import get_dataset_by_id, get_run, init_db, list_datasets, list_runs
    from logimind.backend.main import app

REPO_ROOT = Path(__file__).resolve().parents[2]
REAL_WORLD_DIR = REPO_ROOT / "data" / "real_world"
OLIST_DIR = REAL_WORLD_DIR / "olist"


def load_real_world(name: str) -> dict:
    return json.loads((REAL_WORLD_DIR / f"{name}.json").read_text(encoding="utf-8"))


def load_olist(name: str) -> dict:
    return json.loads((OLIST_DIR / f"{name}.json").read_text(encoding="utf-8"))


@unittest.skipUnless(HAS_FASTAPI, "fastapi is not installed in this environment")
class RealWorldApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self._db_path = Path(self._tmp_dir.name) / "real-world.sqlite3"
        self._env_patcher = patch.dict(
            os.environ,
            {"LOGIMIND_DB_PATH": str(self._db_path)},
            clear=False,
        )
        self._env_patcher.start()
        init_db(self._db_path, DATA_SAMPLES_DIR, extra_dataset_dirs=DATA_REAL_WORLD_DIRS)

    def tearDown(self) -> None:
        self._env_patcher.stop()
        gc.collect()
        self._tmp_dir.cleanup()

    def test_inline_compare_persists_dataset_and_history(self) -> None:
        dataset = load_real_world("real_online_retail_derived")
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/allocations/compare",
                json={"dataset": dataset, "parameters": {"time_limit_seconds": 30}},
            )
            self.assertEqual(response.status_code, 200)
            payload = response.json()["data"]
            self.assertEqual(payload["baseline"]["status"], "NO_SOLUTION_FOUND")
            self.assertEqual(payload["milp"]["status"], "OPTIMAL")
            self.assertEqual(payload["milp"]["summary"]["assigned_orders"], len(dataset["orders"]))
            self.assertIsNone(payload["comparison"]["cost_savings_pct"])
            self.assertEqual(
                payload["comparison"]["cost_savings_absolute"],
                None,
            )

            datasets = client.get("/api/v1/datasets")
            self.assertEqual(datasets.status_code, 200)
            ids = [item["dataset_id"] for item in datasets.json()["data"]]
            self.assertIn("real_online_retail_derived", ids)

            detail = client.get("/api/v1/datasets/real_online_retail_derived")
            self.assertEqual(detail.status_code, 200)
            stored = detail.json()["data"]
            self.assertEqual(stored["metadata"]["source"], "UCI Online Retail")
            self.assertEqual(stored["metadata"]["source_license"],
                             "CC BY 4.0 (Creative Commons Attribution 4.0 International)")
            self.assertEqual(stored["metadata"]["field_provenance"]["observed"][0], "skus[].sku_id")

            runs = client.get("/api/v1/runs?dataset_id=real_online_retail_derived")
            self.assertEqual(runs.status_code, 200)
            run_items = runs.json()["data"]
            self.assertEqual(len(run_items), 2)
            self.assertEqual(
                {item["algorithm"] for item in run_items},
                {"BASELINE", "MILP"},
            )

            milp_run_id = payload["milp"]["run_id"]
            run_detail = client.get(f"/api/v1/runs/{milp_run_id}")
            self.assertEqual(run_detail.status_code, 200)
            stored_run = run_detail.json()["data"]
            self.assertEqual(stored_run["dataset_id"], "real_online_retail_derived")
            self.assertEqual(stored_run["status"], "OPTIMAL")
            self.assertEqual(len(stored_run["allocations"]), len(dataset["orders"]))

        persisted = get_dataset_by_id(self._db_path, "real_online_retail_derived")
        self.assertIsNotNone(persisted)
        self.assertEqual(len(persisted["orders"]), len(dataset["orders"]))
        saved_run = get_run(self._db_path, milp_run_id)
        self.assertIsNotNone(saved_run)
        self.assertEqual(len(saved_run["allocations"]), len(dataset["orders"]))

    def test_observed_dataset_inline_run_and_listing(self) -> None:
        dataset = load_real_world("real_online_retail_observed")
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/allocations/run",
                json={"dataset": dataset, "algorithm": "MILP"},
            )
            self.assertEqual(response.status_code, 200)
            body = response.json()["data"]
            self.assertEqual(body["status"], "OPTIMAL")
            self.assertEqual(body["summary"]["shipping_cost"], 0.0)
            self.assertEqual(len(body["allocations"]), len(dataset["orders"]))

        ids = [item["dataset_id"] for item in list_datasets(self._db_path)]
        self.assertEqual(len(ids), 18)
        self.assertIn("real_online_retail_observed", ids)
        self.assertEqual(len(list_runs(self._db_path)), 1)

    def test_default_startup_seeds_and_runs_synthetic_and_real_world_datasets(self) -> None:
        with TestClient(app) as client:
            listed = client.get("/api/v1/datasets")
            self.assertEqual(listed.status_code, 200)
            items = {item["dataset_id"]: item for item in listed.json()["data"]}
            for dataset_id in (
                "sample-small",
                "real_online_retail_observed",
                "real_olist_observed",
            ):
                self.assertIn(dataset_id, items)
            self.assertTrue(items["sample-small"]["is_synthetic"])
            self.assertEqual(items["sample-small"]["source"], "Synthetic repository fixture")
            self.assertFalse(items["real_online_retail_observed"]["is_synthetic"])
            self.assertIn("UCI Online Retail", items["real_online_retail_observed"]["source"])
            self.assertIn("CC BY-NC-SA 4.0", items["real_olist_observed"]["source_license"])
            self.assertEqual(items["real_olist_observed"]["currency"], "BRL")
            self.assertEqual(items["sample-small"]["currency"], "VND")

            synthetic_compare = client.post(
                "/api/v1/allocations/compare",
                json={"dataset_id": "sample-small"},
            )
            self.assertEqual(synthetic_compare.status_code, 200)
            self.assertEqual(synthetic_compare.json()["data"]["milp"]["status"], "OPTIMAL")

            real_run = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "real_olist_observed", "algorithm": "MILP"},
            )
            self.assertEqual(real_run.status_code, 200)
            self.assertEqual(real_run.json()["data"]["status"], "OPTIMAL")
            self.assertEqual(real_run.json()["data"]["summary"]["shipping_cost"], 2936.19)

    def test_infeasible_real_world_dataset_returns_422_and_persists_run(self) -> None:
        dataset = load_real_world("real_online_retail_infeasible")
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/allocations/run",
                json={"dataset": dataset, "algorithm": "MILP"},
            )
            self.assertEqual(response.status_code, 422)
            body = response.json()
            self.assertFalse(body["success"])
            self.assertEqual(body["error"]["code"], "INFEASIBLE")

            compare = client.post(
                "/api/v1/allocations/compare",
                json={"dataset_id": "real_online_retail_infeasible"},
            )
            self.assertEqual(compare.status_code, 200)
            comparison = compare.json()["data"]
            self.assertEqual(comparison["baseline"]["status"], "NO_SOLUTION_FOUND")
            self.assertEqual(comparison["milp"]["status"], "INFEASIBLE")
            self.assertIsNone(comparison["comparison"]["cost_savings_pct"])

        saved = get_dataset_by_id(self._db_path, "real_online_retail_infeasible")
        self.assertIsNotNone(saved)
        runs = list_runs(self._db_path, limit=10)
        self.assertEqual(len(runs), 3)

    def test_invalid_real_world_dataset_is_rejected_without_persistence(self) -> None:
        dataset = load_real_world("real_online_retail_derived")
        initial_datasets = len(list_datasets(self._db_path))
        broken = copy.deepcopy(dataset)
        broken["dataset_id"] = "real-online-retail-broken"
        del broken["warehouses"][0]["inventory"][next(iter(broken["warehouses"][0]["inventory"]))]
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/allocations/run",
                json={"dataset": broken, "algorithm": "MILP"},
            )
            self.assertEqual(response.status_code, 400)
            self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")
        self.assertEqual(len(list_datasets(self._db_path)), initial_datasets)
        self.assertEqual(list_runs(self._db_path), [])

    def test_olist_derived_inline_compare_persists_provenance(self) -> None:
        dataset = load_olist("real_olist_derived")
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/allocations/compare",
                json={"dataset": dataset, "parameters": {"time_limit_seconds": 30}},
            )
            self.assertEqual(response.status_code, 200)
            payload = response.json()["data"]
            self.assertEqual(payload["milp"]["status"], "OPTIMAL")
            self.assertEqual(
                payload["milp"]["summary"]["assigned_orders"],
                len(dataset["orders"]),
            )
            detail = client.get("/api/v1/datasets/real_olist_derived")
            self.assertEqual(detail.status_code, 200)
            metadata = detail.json()["data"]["metadata"]
            self.assertEqual(metadata["currency"], "BRL")
            self.assertIn("CC BY-NC-SA 4.0", metadata["source_license"])
            runs = client.get("/api/v1/runs?dataset_id=real_olist_derived")
            self.assertEqual(runs.status_code, 200)
            self.assertEqual(len(runs.json()["data"]), 2)


    def test_ui_metadata_constraint_preview_and_health_counts(self) -> None:
        with TestClient(app) as client:
            listed = client.get("/api/v1/datasets").json()["data"]
            items = {item["dataset_id"]: item for item in listed}
            self.assertEqual(items["sample-small"]["dataset_kind"], "BENCHMARK")
            self.assertEqual(items["sample-small"]["total_capacity"], 4)
            self.assertEqual(items["edge-equal-costs"]["dataset_kind"], "EDGE_CASE")
            self.assertEqual(items["sample-infeasible"]["dataset_kind"], "INFEASIBLE")
            self.assertEqual(items["real_olist_derived"]["dataset_kind"], "REAL_WORLD")
            self.assertFalse(items["real_olist_derived"]["is_synthetic"])
            self.assertEqual(items["real_olist_derived"]["total_capacity"], 132)
            self.assertEqual(items["real_olist_derived"]["currency"], "BRL")

            detail = client.get("/api/v1/datasets/real_olist_derived").json()["data"]
            preview = detail["constraint_preview"]
            self.assertEqual(preview["total_orders"], 120)
            self.assertEqual(preview["total_skus"], 32)
            self.assertEqual(preview["total_capacity"], 132)
            self.assertEqual(len(preview["sku_balance"]), 32)
            self.assertEqual(len(preview["order_diagnostics"]), 120)

            infeasible = client.get("/api/v1/datasets/sample-infeasible").json()["data"]
            infeasible_preview = infeasible["constraint_preview"]
            self.assertEqual(infeasible_preview["capacity_shortage"], 1)
            causes = {cause["code"] for cause in infeasible_preview["global_causes"]}
            self.assertIn("GLOBAL_CAPACITY_SHORTAGE", causes)

            health = client.get("/api/v1/health").json()["data"]
            self.assertEqual(health["policy"], "A")
            self.assertEqual(health["datasets_count"], 18)
            self.assertEqual(health["runs_count"], 0)

    def test_what_if_simulation_and_benchmark_suite_endpoints(self) -> None:
        with TestClient(app) as client:
            simulation = client.post(
                "/api/v1/allocations/simulate",
                json={
                    "dataset_id": "sample-small",
                    "capacity_overrides": {"WH-02": 0},
                    "disabled_warehouses": [],
                    "time_limit_seconds": 10,
                },
            )
            self.assertEqual(simulation.status_code, 200)
            payload = simulation.json()["data"]
            self.assertEqual(payload["original_milp"]["status"], "OPTIMAL")
            self.assertEqual(payload["simulated_milp"]["status"], "INFEASIBLE")
            self.assertEqual(payload["simulated_baseline"]["status"], "NO_SOLUTION_FOUND")
            self.assertTrue(payload["status_changed"])
            self.assertEqual(payload["original_total_capacity"], 4)
            self.assertEqual(payload["simulated_total_capacity"], 2)
            self.assertIsNone(payload["delta_cost"])
            self.assertEqual(payload["rerouted_orders"], [])

            benchmarks = client.post("/api/v1/benchmarks/run-all")
            self.assertEqual(benchmarks.status_code, 200)
            suite = benchmarks.json()["data"]
            self.assertEqual(suite["total_datasets"], 18)
            self.assertEqual(suite["executed_runs"], 36)
            self.assertEqual(len(suite["rows"]), 18)
            rows = {row["dataset_id"]: row for row in suite["rows"]}
            self.assertEqual(rows["sample-medium"]["baseline_status"], "FEASIBLE")
            self.assertEqual(rows["sample-medium"]["milp_status"], "OPTIMAL")
            self.assertEqual(rows["sample-medium"]["winner"], "MILP")
            self.assertEqual(rows["real_olist_derived"]["milp_status"], "OPTIMAL")
            self.assertEqual(rows["real_olist_derived"]["winner"], "MILP")
            self.assertEqual(rows["sample-infeasible"]["milp_status"], "INFEASIBLE")
            self.assertEqual(rows["sample-infeasible"]["winner"], "NONE")

        saved_runs = list_runs(self._db_path, limit=200)
        self.assertEqual(len(saved_runs), 36)


if __name__ == "__main__":
    unittest.main()
