"""Liveness and readiness health-check tests."""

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
    from logimind.backend.db import check_database, init_db
    from logimind.backend.main import app


@unittest.skipUnless(HAS_FASTAPI, "fastapi is not installed in this environment")
class HealthCheckTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self._db_path = Path(self._tmp_dir.name) / "health.sqlite3"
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

    def test_health_live_ready_and_compatibility_endpoints_succeed(self):
        with TestClient(app) as client:
            live = client.get("/api/v1/health/live")
            self.assertEqual(live.status_code, 200)
            live_data = live.json()["data"]
            self.assertEqual(live_data["status"], "UP")
            self.assertEqual(live_data["liveness"], "UP")
            self.assertNotIn("database", live_data)

            ready = client.get("/api/v1/health/ready")
            self.assertEqual(ready.status_code, 200)
            ready_data = ready.json()["data"]
            self.assertEqual(ready_data["status"], "READY")
            self.assertEqual(ready_data["readiness"], "READY")
            self.assertEqual(ready_data["database"], "connected")

            health = client.get("/api/v1/health")
            self.assertEqual(health.status_code, 200)
            health_data = health.json()["data"]
            self.assertEqual(health_data["status"], "UP")
            self.assertEqual(health_data["database"], "connected")
            self.assertEqual(health_data["liveness"], "UP")
            self.assertEqual(health_data["readiness"], "READY")

    def test_missing_database_fails_readiness_but_not_liveness(self):
        missing = Path(self._tmp_dir.name) / "missing.sqlite3"
        with (
            patch("logimind.backend.api.get_db_path", return_value=missing),
            TestClient(app) as client,
        ):
            live = client.get("/api/v1/health/live")
            self.assertEqual(live.status_code, 200)
            self.assertEqual(live.json()["data"]["status"], "UP")

            for endpoint in ("/api/v1/health", "/api/v1/health/ready"):
                response = client.get(endpoint)
                self.assertEqual(response.status_code, 503, endpoint)
                body = response.json()
                self.assertFalse(body["success"])
                self.assertEqual(body["error"]["code"], "SERVICE_UNAVAILABLE")
                self.assertEqual(body["error"]["details"][0]["field"], "database")
                self.assertIn("missing", body["error"]["details"][0]["issue"].lower())

    def test_corrupt_database_fails_readiness_check(self):
        corrupt = Path(self._tmp_dir.name) / "corrupt.sqlite3"
        corrupt.write_text("not a sqlite database", encoding="utf-8")
        with (
            patch("logimind.backend.api.get_db_path", return_value=corrupt),
            TestClient(app) as client,
        ):
            ready = client.get("/api/v1/health/ready")
            self.assertEqual(ready.status_code, 503)
            self.assertEqual(ready.json()["error"]["code"], "SERVICE_UNAVAILABLE")
            live = client.get("/api/v1/health/live")
            self.assertEqual(live.status_code, 200)

    def test_check_database_requires_initialized_schema(self):
        empty = Path(self._tmp_dir.name) / "empty.sqlite3"
        empty.touch()
        healthy, reason = check_database(empty)
        self.assertFalse(healthy)
        self.assertIn("schema", reason.lower())

        healthy, reason = check_database(self._db_path)
        self.assertTrue(healthy)
        self.assertIsNone(reason)


if __name__ == "__main__":
    unittest.main()
