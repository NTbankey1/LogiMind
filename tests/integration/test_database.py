"""SQLite persistence and integrity tests for the Logimind backend."""

import sqlite3
from pathlib import Path

import pytest

from logimind.backend.db import (
    get_connection,
    get_dataset_by_id,
    get_run,
    init_db,
    list_datasets,
    list_runs,
    save_run,
    upsert_dataset,
)

SAMPLES_DIR = Path(__file__).resolve().parents[2] / "data" / "samples"


def sample_run(run_id="run-test", dataset_id="sample-small", status="OPTIMAL"):
    return {
        "run_id": run_id,
        "dataset_id": dataset_id,
        "policy": "A",
        "algorithm": "MILP",
        "status": status,
        "termination_reason": "OPTIMALITY_PROVEN" if status == "OPTIMAL" else "INFEASIBILITY_PROVEN",
        "summary": {
            "total_orders": 2,
            "assigned_orders": 2 if status == "OPTIMAL" else 0,
            "shipping_cost": 12.0 if status == "OPTIMAL" else None,
            "objective_value": 12.0 if status == "OPTIMAL" else None,
            "solve_time_seconds": 0.01,
        },
        "warehouse_utilization": [
            {
                "warehouse_id": "WH-01",
                "used_capacity_orders": 2,
                "capacity_orders": 2,
                "utilization_pct": 100.0,
            }
        ],
        "allocations": (
            [
                {"order_id": "ORD-001", "warehouse_id": "WH-01", "shipping_cost": 4.0},
                {"order_id": "ORD-002", "warehouse_id": "WH-01", "shipping_cost": 5.0},
            ]
            if status == "OPTIMAL"
            else []
        ),
        "diagnostics": {"signal": "test"},
    }


def test_init_db_is_idempotent_and_seeds_samples(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    init_db(db_path, SAMPLES_DIR)
    init_db(db_path, SAMPLES_DIR)

    datasets = list_datasets(db_path)
    assert len(datasets) == 10
    assert any(d["dataset_id"] == "sample-small" for d in datasets)

    with get_connection(db_path) as conn:
        versions = conn.execute("SELECT version FROM schema_migrations").fetchall()
    assert [row["version"] for row in versions] == [1]


def test_connection_context_manager_closes_connection(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    with get_connection(db_path) as conn:
        conn.execute("CREATE TABLE t (id INTEGER)")
    with pytest.raises(sqlite3.ProgrammingError):
        conn.execute("SELECT 1")


def test_connection_context_manager_rolls_back_on_error(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    init_db(db_path)
    with pytest.raises(RuntimeError), get_connection(db_path) as conn:
        conn.execute(
            "INSERT INTO allocation_runs VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            ("run-rollback", None, "A", "MILP", "OPTIMAL", "X", "{}", "{}", "[]", "{}", "now"),
        )
        raise RuntimeError("boom")
    assert get_run(db_path, "run-rollback") is None


def test_save_run_and_read_back_roundtrip(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    init_db(db_path)
    payload = sample_run()
    save_run(db_path, payload, {"time_limit_seconds": 30})

    stored = get_run(db_path, "run-test")
    assert stored is not None
    assert stored["run_id"] == "run-test"
    assert stored["dataset_id"] == "sample-small"
    assert stored["status"] == "OPTIMAL"
    assert stored["parameters"] == {"time_limit_seconds": 30}
    assert stored["summary"] == payload["summary"]
    assert stored["warehouse_utilization"] == payload["warehouse_utilization"]
    assert stored["allocations"] == payload["allocations"]
    assert stored["diagnostics"] == {"signal": "test"}

    listed = list_runs(db_path)
    assert len(listed) == 1
    assert listed[0]["run_id"] == "run-test"
    assert listed[0]["shipping_cost"] == 12.0
    assert listed[0]["assigned_orders"] == 2
    assert listed[0]["total_orders"] == 2


def test_duplicate_order_in_same_run_rolls_back_entire_run(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    init_db(db_path)
    payload = sample_run()
    payload["allocations"] = [
        {"order_id": "ORD-001", "warehouse_id": "WH-01", "shipping_cost": 1.0},
        {"order_id": "ORD-001", "warehouse_id": "WH-02", "shipping_cost": 2.0},
    ]
    with pytest.raises(sqlite3.IntegrityError):
        save_run(db_path, payload, {})
    assert get_run(db_path, "run-test") is None
    assert list_runs(db_path) == []


def test_foreign_key_cascade_and_enforcement(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    init_db(db_path)
    save_run(db_path, sample_run(), {})

    with get_connection(db_path) as conn, pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO allocation_results (run_id, order_id, warehouse_id, shipping_cost) "
            "VALUES (?, ?, ?, ?)",
            ("run-missing", "ORD-001", "WH-01", 1.0),
        )

    with get_connection(db_path) as conn:
        conn.execute("DELETE FROM allocation_runs WHERE run_id = ?", ("run-test",))
        remaining = conn.execute(
            "SELECT COUNT(*) AS n FROM allocation_results WHERE run_id = ?", ("run-test",)
        ).fetchone()["n"]
    assert remaining == 0


def test_negative_shipping_cost_is_rejected_by_schema(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    init_db(db_path)
    payload = sample_run()
    payload["allocations"][0]["shipping_cost"] = -1.0
    with pytest.raises(sqlite3.IntegrityError):
        save_run(db_path, payload, {})
    assert get_run(db_path, "run-test") is None


def test_upsert_dataset_persists_and_updates(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    init_db(db_path)
    dataset = {
        "dataset_id": "custom",
        "name": "Custom",
        "description": "First",
        "policy": "A",
        "schema_version": "1.0",
        "skus": [{"sku_id": "S", "name": "S"}],
        "warehouses": [{"warehouse_id": "W", "name": "W", "capacity_orders": 1, "inventory": {"S": 1}}],
        "orders": [{"order_id": "O", "items": {"S": 1}, "shipping_costs": {"W": 1.0}}],
    }
    upsert_dataset(db_path, dataset)
    assert get_dataset_by_id(db_path, "custom") == dataset

    updated = {**dataset, "description": "Second"}
    upsert_dataset(db_path, updated)
    assert get_dataset_by_id(db_path, "custom")["description"] == "Second"

    meta = next(d for d in list_datasets(db_path) if d["dataset_id"] == "custom")
    assert meta["num_orders"] == 1
    assert meta["num_warehouses"] == 1


def test_upsert_dataset_rejects_malformed_input(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    init_db(db_path)
    with pytest.raises(TypeError):
        upsert_dataset(db_path, "not-a-dict")
    with pytest.raises(ValueError):
        upsert_dataset(db_path, {"dataset_id": "missing-fields"})


def test_list_runs_filter_order_and_limit(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    init_db(db_path)
    save_run(db_path, sample_run("run-1", "sample-small"), {})
    save_run(db_path, sample_run("run-2", "sample-medium"), {})
    save_run(db_path, sample_run("run-3", "sample-small"), {})

    small = list_runs(db_path, dataset_id="sample-small")
    assert {r["run_id"] for r in small} == {"run-1", "run-3"}
    assert len(list_runs(db_path, limit=1)) == 1
    assert len(list_runs(db_path, limit=999)) == 3  # clamped to valid range
    assert get_run(db_path, "missing") is None
