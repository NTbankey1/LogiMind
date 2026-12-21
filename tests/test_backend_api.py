import gc
import importlib.util
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

HAS_FASTAPI = importlib.util.find_spec("fastapi") is not None

if HAS_FASTAPI:
    from fastapi.testclient import TestClient

    from logimind.backend.config import DATA_REAL_WORLD_DIRS, DATA_SAMPLES_DIR
    from logimind.backend.db import init_db
    from logimind.backend.main import app


@unittest.skipUnless(HAS_FASTAPI, "fastapi is not installed in this environment")
class BackendApiContractTests(unittest.TestCase):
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

    def test_health_and_datasets_endpoints(self) -> None:
        with TestClient(app) as client:
            health_res = client.get("/api/v1/health")
            self.assertEqual(health_res.status_code, 200)
            health_body = health_res.json()
            self.assertTrue(health_body["success"])
            self.assertEqual(health_body["data"]["status"], "UP")

            datasets_res = client.get("/api/v1/datasets")
            self.assertEqual(datasets_res.status_code, 200)
            datasets_body = datasets_res.json()
            self.assertTrue(datasets_body["success"])
            dataset_ids = [item["dataset_id"] for item in datasets_body["data"]]
            self.assertIn("sample-small", dataset_ids)
            self.assertIn("sample-infeasible", dataset_ids)

            detail_res = client.get("/api/v1/datasets/sample-small")
            self.assertEqual(detail_res.status_code, 200)
            detail_body = detail_res.json()
            self.assertTrue(detail_body["success"])
            self.assertEqual(detail_body["data"]["dataset_id"], "sample-small")

    def test_allocations_run_and_compare_policy_a(self) -> None:
        with TestClient(app) as client:
            baseline_res = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "sample-small", "algorithm": "BASELINE"},
            )
            self.assertEqual(baseline_res.status_code, 200)
            baseline_body = baseline_res.json()
            self.assertTrue(baseline_body["success"])
            self.assertEqual(baseline_body["data"]["status"], "FEASIBLE")
            self.assertEqual(baseline_body["data"]["algorithm"], "BASELINE")

            milp_res = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "sample-small", "algorithm": "MILP"},
            )
            self.assertEqual(milp_res.status_code, 200)
            milp_body = milp_res.json()
            self.assertTrue(milp_body["success"])
            self.assertEqual(milp_body["data"]["status"], "OPTIMAL")
            self.assertEqual(milp_body["data"]["algorithm"], "MILP")

            compare_res = client.post(
                "/api/v1/allocations/compare",
                json={"dataset_id": "sample-small"},
            )
            self.assertEqual(compare_res.status_code, 200)
            compare_body = compare_res.json()
            self.assertTrue(compare_body["success"])
            self.assertIn("baseline", compare_body["data"])
            self.assertIn("milp", compare_body["data"])
            for side in ("baseline", "milp"):
                side_data = compare_body["data"][side]
                self.assertIn("summary", side_data)
                self.assertIsInstance(side_data["allocations"], list)
                self.assertIsInstance(side_data["warehouse_utilization"], list)
            milp_allocations = compare_body["data"]["milp"]["allocations"]
            self.assertEqual(len(milp_allocations), len(milp_body["data"]["allocations"]))

    def test_infeasible_and_missing_dataset_status_codes(self) -> None:
        with TestClient(app) as client:
            infeasible_res = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "sample-infeasible", "algorithm": "MILP"},
            )
            self.assertEqual(infeasible_res.status_code, 422)
            infeasible_body = infeasible_res.json()
            self.assertFalse(infeasible_body["success"])
            self.assertEqual(infeasible_body["error"]["code"], "INFEASIBLE")

            missing_res = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "khong-ton-tai", "algorithm": "MILP"},
            )
            self.assertEqual(missing_res.status_code, 400)
            missing_body = missing_res.json()
            self.assertFalse(missing_body["success"])
            self.assertEqual(missing_body["error"]["code"], "VALIDATION_ERROR")


if __name__ == "__main__":
    unittest.main()