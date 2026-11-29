import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

PROJECT_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DB_PATH = PROJECT_ROOT / "logimind.db"
SAMPLES_DIR = PROJECT_ROOT / "data" / "samples"

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS datasets (
    dataset_id TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allocation_runs (
    run_id TEXT PRIMARY KEY,
    dataset_id TEXT NOT NULL,
    algorithm TEXT NOT NULL,
    status TEXT NOT NULL,
    termination_reason TEXT NOT NULL,
    shipping_cost REAL,
    objective_value REAL,
    total_orders INTEGER,
    assigned_orders INTEGER,
    solve_time_seconds REAL,
    result_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (dataset_id) REFERENCES datasets(dataset_id)
);

CREATE TABLE IF NOT EXISTS allocation_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL,
    order_id TEXT NOT NULL,
    warehouse_id TEXT NOT NULL,
    shipping_cost REAL NOT NULL,
    FOREIGN KEY (run_id) REFERENCES allocation_runs(run_id)
);
"""


def get_db_path() -> Path:
    env_path = os.getenv("LOGIMIND_DB_PATH")
    return Path(env_path) if env_path else DEFAULT_DB_PATH


def get_connection() -> sqlite3.Connection:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        conn.executescript(SCHEMA_SQL)
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)",
            (1, now),
        )
        if SAMPLES_DIR.exists():
            for sample_file in sorted(SAMPLES_DIR.glob("*.json")):
                try:
                    data = json.loads(sample_file.read_text(encoding="utf-8"))
                    if isinstance(data, dict):
                        ds_id = data.get("dataset_id") or sample_file.stem
                        data.setdefault("dataset_id", ds_id)
                        conn.execute(
                            """
                            INSERT OR IGNORE INTO datasets (dataset_id, payload_json, created_at)
                            VALUES (?, ?, ?)
                            """,
                            (ds_id, json.dumps(data, ensure_ascii=False), now),
                        )
                except Exception:
                    continue
        conn.commit()


def upsert_dataset(dataset: Dict[str, Any]) -> str:
    init_db()
    ds_id = str(dataset.get("dataset_id") or "custom_dataset")
    dataset["dataset_id"] = ds_id
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO datasets (dataset_id, payload_json, created_at)
            VALUES (?, ?, ?)
            ON CONFLICT(dataset_id) DO UPDATE SET
                payload_json = excluded.payload_json
            """,
            (ds_id, json.dumps(dataset, ensure_ascii=False), now),
        )
        conn.commit()
    return ds_id


def list_datasets() -> List[Dict[str, Any]]:
    init_db()
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT dataset_id, payload_json, created_at FROM datasets ORDER BY dataset_id ASC"
        ).fetchall()
    items = []
    for row in rows:
        payload = json.loads(row["payload_json"])
        items.append(
            {
                "dataset_id": row["dataset_id"],
                "created_at": row["created_at"],
                "num_orders": len(payload.get("orders", [])) if isinstance(payload.get("orders"), list) else 0,
                "num_warehouses": len(payload.get("warehouses", [])) if isinstance(payload.get("warehouses"), list) else 0,
            }
        )
    return items


def get_dataset_by_id(dataset_id: str) -> Optional[Dict[str, Any]]:
    init_db()
    with get_connection() as conn:
        row = conn.execute(
            "SELECT payload_json FROM datasets WHERE dataset_id = ?",
            (dataset_id,),
        ).fetchone()
    if not row:
        return None
    return json.loads(row["payload_json"])


def save_allocation_run(run_id: str, dataset_id: str, algorithm: str, solver_result: Dict[str, Any]) -> None:
    init_db()
    now = datetime.now(timezone.utc).isoformat()
    summary = solver_result.get("summary") or {}
    status = str(solver_result.get("status") or "UNKNOWN")
    reason = str(solver_result.get("termination_reason") or "UNKNOWN")

    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO allocation_runs (
                run_id, dataset_id, algorithm, status, termination_reason,
                shipping_cost, objective_value, total_orders, assigned_orders,
                solve_time_seconds, result_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                run_id,
                dataset_id,
                algorithm,
                status,
                reason,
                summary.get("shipping_cost"),
                summary.get("objective_value"),
                summary.get("total_orders"),
                summary.get("assigned_orders"),
                summary.get("solve_time_seconds"),
                json.dumps(solver_result, ensure_ascii=False),
                now,
            ),
        )
        for alloc in solver_result.get("allocations") or []:
            conn.execute(
                """
                INSERT INTO allocation_items (run_id, order_id, warehouse_id, shipping_cost)
                VALUES (?, ?, ?, ?)
                """,
                (
                    run_id,
                    str(alloc.get("order_id")),
                    str(alloc.get("warehouse_id")),
                    float(alloc.get("shipping_cost", 0.0)),
                ),
            )
        conn.commit()
