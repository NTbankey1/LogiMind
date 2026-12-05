from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from src.logimind.backend.main import app


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_logimind.sqlite3"
    monkeypatch.setenv("LOGIMIND_DB_PATH", str(db_file))
    with TestClient(app) as test_client:
        yield test_client


def test_health_and_datasets(client: TestClient):
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    body = health.json()
    assert body["success"] is True
    assert body["data"]["status"] == "UP"

    datasets = client.get("/api/v1/datasets")
    assert datasets.status_code == 200
    items = datasets.json()["data"]
    assert isinstance(items, list)
    assert any(d["dataset_id"] == "sample-small" for d in items)

    detail = client.get("/api/v1/datasets/sample-small")
    assert detail.status_code == 200
    assert detail.json()["data"]["dataset_id"] == "sample-small"


def test_run_baseline_milp_and_compare(client: TestClient):
    base = client.post(
        "/api/v1/allocations/run",
        json={"dataset_id": "sample-small", "algorithm": "BASELINE", "parameters": {"time_limit_seconds": 10}},
    )
    assert base.status_code == 200
    assert base.json()["data"]["status"] in ("OPTIMAL", "FEASIBLE")

    milp = client.post(
        "/api/v1/allocations/run",
        json={"dataset_id": "sample-small", "algorithm": "MILP", "parameters": {"time_limit_seconds": 10}},
    )
    assert milp.status_code == 200
    assert milp.json()["data"]["status"] in ("OPTIMAL", "FEASIBLE")

    cmp = client.post(
        "/api/v1/allocations/compare",
        json={"dataset_id": "sample-small", "parameters": {"time_limit_seconds": 10}},
    )
    assert cmp.status_code == 200
    cmp_data = cmp.json()["data"]
    assert "baseline" in cmp_data and "milp" in cmp_data and "comparison" in cmp_data


def test_infeasible_returns_422_and_bad_input_returns_400(client: TestClient):
    infeasible = client.post(
        "/api/v1/allocations/run",
        json={"dataset_id": "sample-infeasible", "algorithm": "MILP", "parameters": {"time_limit_seconds": 10}},
    )
    assert infeasible.status_code == 422
    assert infeasible.json()["error"]["code"] == "INFEASIBLE"

    bad = client.post(
        "/api/v1/allocations/run",
        json={"dataset_id": "nonexistent-dataset", "algorithm": "MILP"},
    )
    assert bad.status_code == 400
    assert bad.json()["error"]["code"] == "VALIDATION_ERROR"
