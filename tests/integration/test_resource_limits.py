"""Boundary and invalid-value tests for configurable API resource limits."""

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

    from logimind.algorithms import optimize as real_optimize
    from logimind.backend.config import (
        DATA_REAL_WORLD_DIRS,
        DATA_SAMPLES_DIR,
        get_default_solver_time_limit_seconds,
        get_max_dataset_orders,
        get_max_dataset_skus,
        get_max_dataset_warehouses,
        get_max_request_body_bytes,
        get_max_solver_time_limit_seconds,
    )
    from logimind.backend.db import init_db, list_datasets, list_runs
    from logimind.backend.main import app


def base_inline_dataset(dataset_id="limits-inline"):
    return {
        "schema_version": "1.0",
        "dataset_id": dataset_id,
        "name": "Resource Limit Example",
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
class ResourceLimitConfigTests(unittest.TestCase):
    def test_invalid_env_values_fall_back_to_defaults(self):
        invalid_env = {
            "LOGIMIND_MAX_SOLVER_TIME_LIMIT_SECONDS": "nan",
            "LOGIMIND_DEFAULT_SOLVER_TIME_LIMIT_SECONDS": "inf",
            "LOGIMIND_MAX_REQUEST_BODY_BYTES": "-1",
            "LOGIMIND_MAX_DATASET_WAREHOUSES": "not-an-int",
            "LOGIMIND_MAX_DATASET_ORDERS": "0",
            "LOGIMIND_MAX_DATASET_SKUS": "-10",
        }
        with patch.dict(os.environ, invalid_env, clear=False):
            self.assertEqual(get_max_solver_time_limit_seconds(), 300.0)
            self.assertEqual(get_default_solver_time_limit_seconds(), 30.0)
            self.assertEqual(get_max_request_body_bytes(), 1024 * 1024)
            self.assertEqual(get_max_dataset_warehouses(), 100)
            self.assertEqual(get_max_dataset_orders(), 1000)
            self.assertEqual(get_max_dataset_skus(), 200)

    def test_default_time_limit_is_clamped_to_max(self):
        env = {
            "LOGIMIND_DEFAULT_SOLVER_TIME_LIMIT_SECONDS": "999",
            "LOGIMIND_MAX_SOLVER_TIME_LIMIT_SECONDS": "45",
        }
        with patch.dict(os.environ, env, clear=False):
            self.assertEqual(get_default_solver_time_limit_seconds(), 45.0)
            self.assertEqual(get_max_solver_time_limit_seconds(), 45.0)

    def test_valid_env_overrides_are_interpreted(self):
        env = {
            "LOGIMIND_MAX_SOLVER_TIME_LIMIT_SECONDS": "12.5",
            "LOGIMIND_DEFAULT_SOLVER_TIME_LIMIT_SECONDS": "7.5",
            "LOGIMIND_MAX_REQUEST_BODY_BYTES": "2048",
            "LOGIMIND_MAX_DATASET_WAREHOUSES": "9",
            "LOGIMIND_MAX_DATASET_ORDERS": "81",
            "LOGIMIND_MAX_DATASET_SKUS": "11",
        }
        with patch.dict(os.environ, env, clear=False):
            self.assertEqual(get_max_solver_time_limit_seconds(), 12.5)
            self.assertEqual(get_default_solver_time_limit_seconds(), 7.5)
            self.assertEqual(get_max_request_body_bytes(), 2048)
            self.assertEqual(get_max_dataset_warehouses(), 9)
            self.assertEqual(get_max_dataset_orders(), 81)
            self.assertEqual(get_max_dataset_skus(), 11)


@unittest.skipUnless(HAS_FASTAPI, "fastapi is not installed in this environment")
class ResourceLimitApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self._db_path = Path(self._tmp_dir.name) / "limits.sqlite3"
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

    def test_solver_time_limit_boundaries(self):
        env = {
            "LOGIMIND_MAX_SOLVER_TIME_LIMIT_SECONDS": "5",
            "LOGIMIND_DEFAULT_SOLVER_TIME_LIMIT_SECONDS": "2",
        }
        with patch.dict(os.environ, env, clear=False), TestClient(app) as client:
            at_max = client.post(
                "/api/v1/allocations/run",
                json={
                    "dataset_id": "sample-small",
                    "algorithm": "MILP",
                    "parameters": {"time_limit_seconds": 5},
                },
            )
            self.assertEqual(at_max.status_code, 200)
            self.assertEqual(len(list_runs(self._db_path)), 1)

            above_max = client.post(
                "/api/v1/allocations/run",
                json={
                    "dataset_id": "sample-small",
                    "algorithm": "MILP",
                    "parameters": {"time_limit_seconds": 5.01},
                },
            )
            self.assertEqual(above_max.status_code, 400)
            body = above_max.json()
            self.assertEqual(body["error"]["code"], "VALIDATION_ERROR")
            self.assertIn(
                "parameters.time_limit_seconds",
                {d["field"] for d in body["error"]["details"]},
            )
            self.assertEqual(len(list_runs(self._db_path)), 1)

            compare_above = client.post(
                "/api/v1/allocations/compare",
                json={
                    "dataset_id": "sample-small",
                    "parameters": {"time_limit_seconds": 6},
                },
            )
            self.assertEqual(compare_above.status_code, 400)
            self.assertEqual(compare_above.json()["error"]["code"], "VALIDATION_ERROR")

            null_limit = client.post(
                "/api/v1/allocations/run",
                json={
                    "dataset_id": "sample-small",
                    "algorithm": "MILP",
                    "parameters": {"time_limit_seconds": None},
                },
            )
            self.assertEqual(null_limit.status_code, 200)
            self.assertEqual(len(list_runs(self._db_path)), 2)

    def test_configured_default_time_limit_passed_to_solver(self):
        env = {
            "LOGIMIND_DEFAULT_SOLVER_TIME_LIMIT_SECONDS": "1.5",
            "LOGIMIND_MAX_SOLVER_TIME_LIMIT_SECONDS": "10",
        }
        with (
            patch.dict(os.environ, env, clear=False),
            patch("logimind.backend.services.optimize", wraps=real_optimize) as mocked,
            TestClient(app) as client,
        ):
            response = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "sample-small", "algorithm": "MILP"},
            )
            self.assertEqual(response.status_code, 200)
        self.assertEqual(mocked.call_args.kwargs["time_limit_seconds"], 1.5)

    def test_request_body_size_exact_boundary_and_oversized(self):
        with (
            patch.dict(
                os.environ,
                {"LOGIMIND_MAX_REQUEST_BODY_BYTES": "512"},
                clear=False,
            ),
            TestClient(app) as client,
        ):
            body = {"dataset_id": "sample-small", "algorithm": "MILP"}
            overhead = len(json.dumps({**body, "padding": ""}).encode("utf-8"))
            padding_length = 512 - overhead
            self.assertGreaterEqual(padding_length, 0)
            body["padding"] = "x" * padding_length
            exact_bytes = json.dumps(body).encode("utf-8")
            self.assertEqual(len(exact_bytes), 512)

            exact = client.post(
                "/api/v1/allocations/run",
                content=exact_bytes,
                headers={"Content-Type": "application/json"},
            )
            self.assertEqual(exact.status_code, 200)
            runs_before = len(list_runs(self._db_path))

            oversized = client.post(
                "/api/v1/allocations/run",
                content=exact_bytes + b" ",
                headers={"Content-Type": "application/json"},
            )
            self.assertEqual(oversized.status_code, 413)
            error = oversized.json()["error"]
            self.assertEqual(error["code"], "PAYLOAD_TOO_LARGE")
            self.assertIn("body", {d["field"] for d in error["details"]})
            self.assertEqual(len(list_runs(self._db_path)), runs_before)

    def test_dataset_dimension_limits_inline_and_stored(self):
        env = {
            "LOGIMIND_MAX_DATASET_WAREHOUSES": "1",
            "LOGIMIND_MAX_DATASET_ORDERS": "1",
            "LOGIMIND_MAX_DATASET_SKUS": "1",
        }
        with patch.dict(os.environ, env, clear=False), TestClient(app) as client:
            exact_boundary = base_inline_dataset("inline-boundary")
            boundary_res = client.post(
                "/api/v1/allocations/run",
                json={"dataset": exact_boundary, "algorithm": "BASELINE"},
            )
            self.assertEqual(boundary_res.status_code, 200)

            too_many_orders = copy.deepcopy(base_inline_dataset("too-many-orders"))
            too_many_orders["orders"].append({
                "order_id": "ORD-002",
                "items": {"SKU-A": 1},
                "shipping_costs": {"WH-01": 3.0},
            })
            orders_res = client.post(
                "/api/v1/allocations/run",
                json={"dataset": too_many_orders, "algorithm": "BASELINE"},
            )
            self.assertEqual(orders_res.status_code, 400)
            self.assertEqual(orders_res.json()["error"]["code"], "VALIDATION_ERROR")
            self.assertIn(
                "dataset.orders",
                {d["field"] for d in orders_res.json()["error"]["details"]},
            )

            too_many_warehouses = copy.deepcopy(base_inline_dataset("too-many-wh"))
            too_many_warehouses["warehouses"].append({
                "warehouse_id": "WH-02",
                "name": "Warehouse South",
                "capacity_orders": 1,
                "inventory": {"SKU-A": 5},
            })
            warehouses_res = client.post(
                "/api/v1/allocations/run",
                json={"dataset": too_many_warehouses, "algorithm": "BASELINE"},
            )
            self.assertEqual(warehouses_res.status_code, 400)
            self.assertIn(
                "dataset.warehouses",
                {d["field"] for d in warehouses_res.json()["error"]["details"]},
            )

            too_many_skus = copy.deepcopy(base_inline_dataset("too-many-skus"))
            too_many_skus["skus"].append({"sku_id": "SKU-B", "name": "Product Beta"})
            too_many_skus["warehouses"][0]["inventory"]["SKU-B"] = 5
            too_many_skus["orders"][0]["items"]["SKU-B"] = 1
            skus_res = client.post(
                "/api/v1/allocations/run",
                json={"dataset": too_many_skus, "algorithm": "BASELINE"},
            )
            self.assertEqual(skus_res.status_code, 400)
            self.assertIn(
                "dataset.skus",
                {d["field"] for d in skus_res.json()["error"]["details"]},
            )

            stored_res = client.post(
                "/api/v1/allocations/run",
                json={"dataset_id": "sample-small", "algorithm": "MILP"},
            )
            self.assertEqual(stored_res.status_code, 400)
            stored_fields = {
                d["field"] for d in stored_res.json()["error"]["details"]
            }
            self.assertTrue(
                {"dataset.warehouses", "dataset.orders", "dataset.skus"}.issubset(stored_fields)
            )

            compare_stored = client.post(
                "/api/v1/allocations/compare",
                json={"dataset_id": "sample-small"},
            )
            self.assertEqual(compare_stored.status_code, 400)

            dataset_ids = {item["dataset_id"] for item in list_datasets(self._db_path)}
            self.assertIn("inline-boundary", dataset_ids)
            self.assertNotIn("too-many-orders", dataset_ids)
            self.assertNotIn("too-many-wh", dataset_ids)
            self.assertNotIn("too-many-skus", dataset_ids)
            self.assertEqual(len(list_runs(self._db_path)), 1)


if __name__ == "__main__":
    unittest.main()
