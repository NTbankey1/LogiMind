"""End-to-end workflow verification: dataset -> solver -> API -> SQLite -> history."""

import gc
import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from logimind.algorithms import optimize
from logimind.algorithms.result import verify
from scripts.validate_dataset import validate_dataset_data

HAS_FASTAPI = importlib.util.find_spec("fastapi") is not None

if HAS_FASTAPI:
    from fastapi.testclient import TestClient

    from logimind.backend.config import DATA_REAL_WORLD_DIRS, DATA_SAMPLES_DIR
    from logimind.backend.db import init_db
    from logimind.backend.main import app

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLES = REPO_ROOT / "data" / "samples"


def load_sample(name):
    return json.loads((SAMPLES / name).read_text(encoding="utf-8"))


@unittest.skipUnless(HAS_FASTAPI, "fastapi is not installed in this environment")
class EndToEndWorkflowTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self._db_path = Path(self._tmp_dir.name) / "e2e.sqlite3"
        self._env_patcher = patch.dict(
            os.environ, {"LOGIMIND_DB_PATH": str(self._db_path)}, clear=False
        )
        self._env_patcher.start()
        init_db(self._db_path, DATA_SAMPLES_DIR, extra_dataset_dirs=DATA_REAL_WORLD_DIRS)

    def tearDown(self) -> None:
        self._env_patcher.stop()
        gc.collect()
        self._tmp_dir.cleanup()

    def test_full_workflow_on_sample_medium(self):
        dataset = load_sample("sample_medium.json")

        # 1. Dataset validation.
        valid, errors = validate_dataset_data(dataset)
        self.assertTrue(valid, errors)

        # 2. Optimization engine directly, on an unmodified copy.
        baseline = optimize(dataset, "BASELINE")
        milp = optimize(dataset, "MILP")
        self.assertEqual(baseline["status"], "FEASIBLE")
        self.assertEqual(milp["status"], "OPTIMAL")
        self.assertLessEqual(milp["summary"]["shipping_cost"], baseline["summary"]["shipping_cost"])

        # 3. Independent invariant verification of both solutions.
        for result in (baseline, milp):
            assignment = {a["order_id"]: a["warehouse_id"] for a in result["allocations"]}
            _, cost, _, _ = verify(dataset, assignment)
            self.assertAlmostEqual(cost, result["summary"]["shipping_cost"], places=6)
            self.assertEqual(result["summary"]["assigned_orders"], len(dataset["orders"]))

        # 4. API compare, persisting both runs into SQLite.
        with TestClient(app) as client:
            compare_res = client.post(
                "/api/v1/allocations/compare",
                json={"dataset_id": "sample-medium", "parameters": {"time_limit_seconds": 30}},
            )
            self.assertEqual(compare_res.status_code, 200)
            compare = compare_res.json()["data"]
            self.assertEqual(compare["milp"]["status"], "OPTIMAL")
            self.assertEqual(compare["baseline"]["status"], "FEASIBLE")
            self.assertAlmostEqual(
                compare["milp"]["shipping_cost"], milp["summary"]["shipping_cost"], places=6
            )
            self.assertGreaterEqual(compare["comparison"]["cost_savings_absolute"], 0)

            # 5. History endpoints read the persisted runs back unchanged.
            runs = client.get("/api/v1/runs?dataset_id=sample-medium").json()["data"]
            self.assertEqual(len(runs), 2)
            for side_key in ("baseline", "milp"):
                side = compare[side_key]
                detail = client.get(f"/api/v1/runs/{side['run_id']}")
                self.assertEqual(detail.status_code, 200)
                stored = detail.json()["data"]
                self.assertEqual(stored["status"], side["status"])
                self.assertEqual(stored["allocations"], side["allocations"])
                self.assertEqual(stored["summary"]["shipping_cost"], side["shipping_cost"])

                assignment = {
                    a["order_id"]: a["warehouse_id"] for a in stored["allocations"]
                }
                _, recomputed_cost, _, _ = verify(dataset, assignment)
                self.assertAlmostEqual(recomputed_cost, stored["summary"]["shipping_cost"], places=6)

    def test_infeasible_workflow_returns_422_and_persists_proof_status(self):
        dataset = load_sample("sample_infeasible.json")
        valid, errors = validate_dataset_data(dataset)
        self.assertTrue(valid, errors)

        with TestClient(app) as client:
            response = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "sample-infeasible", "algorithm": "MILP"},
            )
            self.assertEqual(response.status_code, 422)
            self.assertEqual(response.json()["error"]["code"], "INFEASIBLE")

            runs = client.get("/api/v1/runs?dataset_id=sample-infeasible").json()["data"]
            self.assertEqual(len(runs), 1)
            self.assertEqual(runs[0]["status"], "INFEASIBLE")
            self.assertIsNone(runs[0]["shipping_cost"])
            self.assertEqual(runs[0]["assigned_orders"], 0)

    def test_inline_dataset_full_workflow_and_history_detail(self):
        dataset = load_sample("sample_small.json")
        dataset = {**dataset, "dataset_id": "e2e-inline"}
        with TestClient(app) as client:
            run_res = client.post(
                "/api/v1/allocations/run",
                json={
                    "dataset": dataset,
                    "algorithm": "MILP",
                    "parameters": {"time_limit_seconds": 15},
                },
            )
            self.assertEqual(run_res.status_code, 200)
            data = run_res.json()["data"]
            self.assertEqual(data["status"], "OPTIMAL")
            self.assertEqual(data["summary"]["shipping_cost"], 12.0)

            detail = client.get(f"/api/v1/runs/{data['run_id']}").json()["data"]
            self.assertEqual(detail["dataset_id"], "e2e-inline")
            self.assertEqual(detail["parameters"], {"time_limit_seconds": 15})
            self.assertEqual(len(detail["allocations"]), 3)

            stored_dataset = client.get("/api/v1/datasets/e2e-inline").json()["data"]
            self.assertEqual(stored_dataset["dataset_id"], "e2e-inline")


if __name__ == "__main__":
    unittest.main()
