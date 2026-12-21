"""Extended backend API contract and persistence tests."""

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
    from logimind.backend.db import get_run, init_db, list_datasets, list_runs
    from logimind.backend.main import app

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_SMALL = json.loads(
    (REPO_ROOT / "data" / "samples" / "sample_small.json").read_text(encoding="utf-8")
)


def inline_dataset(dataset_id="inline-one"):
    return {
        "schema_version": "1.0",
        "dataset_id": dataset_id,
        "name": "Inline Example",
        "description": "Single warehouse, single order inline Policy A dataset.",
        "policy": "A",
        "skus": [{"sku_id": "SKU-A", "name": "Product Alpha"}],
        "warehouses": [
            {
                "warehouse_id": "WH-01",
                "name": "Warehouse North",
                "capacity_orders": 1,
                "inventory": {"SKU-A": 10},
            }
        ],
        "orders": [
            {
                "order_id": "ORD-001",
                "items": {"SKU-A": 2},
                "shipping_costs": {"WH-01": 4.0},
            }
        ],
    }


@unittest.skipUnless(HAS_FASTAPI, "fastapi is not installed in this environment")
class BackendExtendedTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self._db_path = Path(self._tmp_dir.name) / "test_logimind.sqlite3"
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

    def test_invalid_inline_dataset_returns_400_without_persisting(self):
        baseline_dataset_count = len(list_datasets(self._db_path))
        with TestClient(app, raise_server_exceptions=False) as client:
            malformed = client.post(
                "/api/v1/allocations/run",
                json={"dataset": {"dataset_id": "bad"}, "algorithm": "MILP"},
            )
            self.assertEqual(malformed.status_code, 400)
            body = malformed.json()
            self.assertFalse(body["success"])
            self.assertEqual(body["error"]["code"], "VALIDATION_ERROR")
            self.assertTrue(body["error"]["details"])

            policy_b = inline_dataset("policy-b")
            policy_b["policy"] = "B"
            policy_b_res = client.post(
                "/api/v1/allocations/run",
                json={"dataset": policy_b, "algorithm": "MILP"},
            )
            self.assertEqual(policy_b_res.status_code, 400)
            self.assertEqual(policy_b_res.json()["error"]["code"], "VALIDATION_ERROR")

        self.assertEqual(len(list_datasets(self._db_path)), baseline_dataset_count)
        self.assertEqual(list_runs(self._db_path), [])

    def test_valid_inline_run_persists_dataset_and_run_history(self):
        dataset = inline_dataset()
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/allocations/run",
                json={"dataset": dataset, "algorithm": "BASELINE"},
            )
            self.assertEqual(response.status_code, 200)
            data = response.json()["data"]
            self.assertEqual(data["status"], "FEASIBLE")
            self.assertEqual(data["summary"]["shipping_cost"], 4.0)
            self.assertEqual(len(data["allocations"]), 1)

            detail = client.get("/api/v1/datasets/inline-one")
            self.assertEqual(detail.status_code, 200)
            self.assertEqual(detail.json()["data"]["dataset_id"], "inline-one")

            runs = client.get("/api/v1/runs")
            self.assertEqual(runs.status_code, 200)
            items = runs.json()["data"]
            self.assertEqual(len(items), 1)
            self.assertEqual(items[0]["run_id"], data["run_id"])
            self.assertEqual(items[0]["dataset_id"], "inline-one")
            self.assertEqual(items[0]["algorithm"], "BASELINE")

            run_detail = client.get(f"/api/v1/runs/{data['run_id']}")
            self.assertEqual(run_detail.status_code, 200)
            record = run_detail.json()["data"]
            self.assertEqual(record["allocations"], data["allocations"])
            self.assertEqual(record["summary"]["shipping_cost"], 4.0)
            self.assertEqual(record["parameters"], {})

    def test_valid_inline_compare_persists_both_runs(self):
        dataset = inline_dataset("inline-compare")
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/allocations/compare",
                json={"dataset": dataset, "parameters": {"time_limit_seconds": 5}},
            )
            self.assertEqual(response.status_code, 200)
            payload = response.json()["data"]
            self.assertEqual(payload["baseline"]["status"], "FEASIBLE")
            self.assertEqual(payload["milp"]["status"], "OPTIMAL")
            self.assertEqual(payload["comparison"]["cost_savings_absolute"], 0.0)
            self.assertIn("diagnostics", payload["milp"])

            runs = client.get("/api/v1/runs?dataset_id=inline-compare").json()["data"]
            self.assertEqual(len(runs), 2)
            self.assertEqual({r["algorithm"] for r in runs}, {"BASELINE", "MILP"})
            detail = client.get("/api/v1/datasets/inline-compare")
            self.assertEqual(detail.status_code, 200)

    def test_compare_invalid_dataset_returns_400(self):
        with TestClient(app, raise_server_exceptions=False) as client:
            response = client.post(
                "/api/v1/allocations/compare",
                json={"dataset": {"dataset_id": "bad", "policy": "A"}},
            )
            self.assertEqual(response.status_code, 400)
            self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")
        self.assertEqual(list_runs(self._db_path), [])

    def test_request_validation_errors(self):
        bad_bodies = [
            {"algorithm": "MILP"},
            {"dataset_id": "sample-small", "dataset": SAMPLE_SMALL, "algorithm": "MILP"},
            {"dataset_id": "sample-small", "algorithm": "FOO"},
            {"dataset_id": "sample-small", "algorithm": "MILP", "parameters": {"time_limit_seconds": 0}},
            {"dataset_id": "sample-small", "algorithm": "MILP", "parameters": {"time_limit_seconds": -1}},
            {"dataset_id": "sample-small", "algorithm": "MILP", "parameters": {"time_limit_seconds": "5"}},
            {"dataset_id": "sample-small", "algorithm": "MILP", "parameters": {"time_limit_seconds": True}},
            {"dataset_id": "sample-small", "algorithm": "MILP", "parameters": []},
            {"dataset_id": "sample-small", "algorithm": "MILP", "parameters": {"seed": "x"}},
            {"dataset_id": "sample-small", "algorithm": "MILP", "parameters": {"seed": True}},
        ]
        with TestClient(app) as client:
            for body in bad_bodies:
                response = client.post("/api/v1/allocations/run", json=body)
                self.assertEqual(response.status_code, 400, body)
                self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR", body)

            invalid_json = client.post(
                "/api/v1/allocations/run",
                content=b"{not-json",
                headers={"Content-Type": "application/json"},
            )
            self.assertEqual(invalid_json.status_code, 400)

            list_body = client.post("/api/v1/allocations/run", json=["not", "object"])
            self.assertEqual(list_body.status_code, 400)

            compare_both = client.post(
                "/api/v1/allocations/compare",
                json={"dataset_id": "sample-small", "dataset": SAMPLE_SMALL},
            )
            self.assertEqual(compare_both.status_code, 400)

    def test_infeasible_run_returns_422_and_is_stored(self):
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "sample-infeasible", "algorithm": "MILP"},
            )
            self.assertEqual(response.status_code, 422)
            self.assertEqual(response.json()["error"]["code"], "INFEASIBLE")

            runs = client.get("/api/v1/runs").json()["data"]
            self.assertEqual(len(runs), 1)
            self.assertEqual(runs[0]["status"], "INFEASIBLE")
            self.assertIsNone(runs[0]["shipping_cost"])

            stored = get_run(self._db_path, runs[0]["run_id"])
            self.assertIsNotNone(stored)
            self.assertEqual(stored["allocations"], [])
            self.assertIsNone(stored["summary"]["shipping_cost"])

    def test_baseline_failure_returns_200_no_solution_found(self):
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "sample-infeasible", "algorithm": "BASELINE"},
            )
            self.assertEqual(response.status_code, 200)
            data = response.json()["data"]
            self.assertEqual(data["status"], "NO_SOLUTION_FOUND")
            self.assertEqual(data["termination_reason"], "BASELINE_FAILED")
            self.assertEqual(data["allocations"], [])
            self.assertIsNone(data["summary"]["shipping_cost"])

    def test_not_found_and_query_validation(self):
        with TestClient(app) as client:
            missing_dataset = client.get("/api/v1/datasets/does-not-exist")
            self.assertEqual(missing_dataset.status_code, 404)
            self.assertEqual(missing_dataset.json()["error"]["code"], "NOT_FOUND")

            missing_run = client.get("/api/v1/runs/run-does-not-exist")
            self.assertEqual(missing_run.status_code, 404)
            self.assertEqual(missing_run.json()["error"]["code"], "NOT_FOUND")

            for limit in (0, 201):
                invalid = client.get(f"/api/v1/runs?limit={limit}")
                self.assertEqual(invalid.status_code, 400)
                self.assertEqual(invalid.json()["error"]["code"], "VALIDATION_ERROR")

    def test_history_filter_and_limit(self):
        with TestClient(app) as client:
            for dataset_id in ("sample-small", "sample-medium", "sample-small"):
                response = client.post(
                    "/api/v1/allocations/run",
                    json={"dataset_id": dataset_id, "algorithm": "MILP"},
                )
                self.assertEqual(response.status_code, 200)

            all_runs = client.get("/api/v1/runs").json()["data"]
            self.assertEqual(len(all_runs), 3)

            small_runs = client.get("/api/v1/runs?dataset_id=sample-small").json()["data"]
            self.assertEqual(len(small_runs), 2)
            self.assertTrue(all(r["dataset_id"] == "sample-small" for r in small_runs))

            limited = client.get("/api/v1/runs?limit=1").json()["data"]
            self.assertEqual(len(limited), 1)

            total = client.get("/api/v1/datasets").json()["data"]
            small_meta = next(d for d in total if d["dataset_id"] == "sample-small")
            self.assertEqual(small_meta["num_orders"], 3)
            self.assertEqual(small_meta["num_warehouses"], 2)
            self.assertEqual(small_meta["num_skus"], 2)

    def test_solver_timeout_mapping_never_becomes_infeasible(self):
        timeout_payload = {
            "dataset_id": "sample-small",
            "policy": "A",
            "algorithm": "MILP",
            "status": "NO_SOLUTION_FOUND",
            "termination_reason": "TIME_LIMIT",
            "summary": {
                "total_orders": 3,
                "assigned_orders": 0,
                "shipping_cost": None,
                "objective_value": None,
                "solve_time_seconds": 0.01,
            },
            "warehouse_utilization": [],
            "allocations": [],
            "diagnostics": {"solver_message": "Time limit"},
        }
        with (
            patch("logimind.backend.services.optimize", return_value=timeout_payload),
            TestClient(app) as client,
        ):
            response = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "sample-small", "algorithm": "MILP"},
            )
            self.assertEqual(response.status_code, 200)
            data = response.json()["data"]
            self.assertEqual(data["status"], "NO_SOLUTION_FOUND")
            self.assertEqual(data["termination_reason"], "TIME_LIMIT")
            self.assertEqual(data["allocations"], [])
            self.assertIsNone(data["summary"]["shipping_cost"])

        error_payload = copy.deepcopy(timeout_payload)
        error_payload["status"] = "ERROR"
        error_payload["termination_reason"] = "SOLVER_ERROR"
        with (
            patch("logimind.backend.services.optimize", return_value=error_payload),
            TestClient(app) as client,
        ):
            response = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "sample-small", "algorithm": "MILP"},
            )
            self.assertEqual(response.status_code, 500)
            self.assertEqual(response.json()["error"]["code"], "SOLVER_ERROR")

    def test_health_reports_actual_solver_backend(self):
        with TestClient(app) as client:
            health = client.get("/api/v1/health").json()["data"]
            self.assertEqual(health["status"], "UP")
            self.assertEqual(health["solver_backend"], "logimind.algorithms")
            self.assertIn(health["database"], ("connected", "initialized"))


if __name__ == "__main__":
    unittest.main()
