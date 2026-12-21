import json
import sqlite3
from collections.abc import Generator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCHEMA_VERSION_SQL = 1

CREATE_TABLES_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS datasets (
    dataset_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    policy TEXT NOT NULL,
    schema_version TEXT NOT NULL,
    num_warehouses INTEGER NOT NULL,
    num_orders INTEGER NOT NULL,
    num_skus INTEGER NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allocation_runs (
    run_id TEXT PRIMARY KEY,
    dataset_id TEXT,
    policy TEXT NOT NULL,
    algorithm TEXT NOT NULL,
    status TEXT NOT NULL,
    termination_reason TEXT NOT NULL,
    parameters_json TEXT NOT NULL,
    summary_json TEXT NOT NULL,
    warehouse_utilization_json TEXT NOT NULL,
    diagnostics_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allocation_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL,
    order_id TEXT NOT NULL,
    warehouse_id TEXT NOT NULL,
    shipping_cost REAL NOT NULL CHECK (shipping_cost >= 0),
    FOREIGN KEY (run_id) REFERENCES allocation_runs(run_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_allocation_results_run_order
    ON allocation_results(run_id, order_id);
CREATE INDEX IF NOT EXISTS idx_allocation_runs_dataset_created
    ON allocation_runs(dataset_id, created_at);
CREATE INDEX IF NOT EXISTS idx_allocation_runs_created
    ON allocation_runs(created_at);
"""


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


@contextmanager
def get_connection(db_path: Path) -> Generator[sqlite3.Connection, None, None]:
    """Open a short-lived SQLite connection and always close it.

    Commits on normal exit, rolls back on error, and applies foreign-key and
    busy-timeout settings for every connection.
    """
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=30.0)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA busy_timeout = 5000;")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Path, samples_dir: Path | None = None) -> None:
    with get_connection(db_path) as conn:
        conn.executescript(CREATE_TABLES_SQL)
        cur = conn.execute(
            "SELECT version FROM schema_migrations WHERE version = ?",
            (SCHEMA_VERSION_SQL,),
        )
        if cur.fetchone() is None:
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
                (SCHEMA_VERSION_SQL, utc_now_iso()),
            )

    if samples_dir and samples_dir.exists():
        seed_sample_datasets(db_path, samples_dir)


def upsert_dataset(db_path: Path, dataset: dict[str, Any]) -> None:
    if not isinstance(dataset, dict):
        raise TypeError("Dataset must be a JSON object")
    required = ("dataset_id", "name", "description")
    missing = [field for field in required if not isinstance(dataset.get(field), str) or not dataset.get(field)]
    if missing:
        raise ValueError(f"Dataset is missing required fields: {', '.join(missing)}")

    dataset_id = dataset["dataset_id"]
    payload_json = json.dumps(dataset, ensure_ascii=False)
    with get_connection(db_path) as conn:
        conn.execute(
            """
            INSERT INTO datasets (
                dataset_id, name, description, policy, schema_version,
                num_warehouses, num_orders, num_skus, payload_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(dataset_id) DO UPDATE SET
                name = excluded.name,
                description = excluded.description,
                policy = excluded.policy,
                schema_version = excluded.schema_version,
                num_warehouses = excluded.num_warehouses,
                num_orders = excluded.num_orders,
                num_skus = excluded.num_skus,
                payload_json = excluded.payload_json
            """,
            (
                dataset_id,
                dataset["name"],
                dataset["description"],
                dataset.get("policy", "A"),
                dataset.get("schema_version", "1.0"),
                len(dataset.get("warehouses", [])),
                len(dataset.get("orders", [])),
                len(dataset.get("skus", [])),
                payload_json,
                utc_now_iso(),
            ),
        )


def seed_sample_datasets(db_path: Path, samples_dir: Path) -> None:
    for sample_file in sorted(samples_dir.glob("*.json")):
        try:
            data = json.loads(sample_file.read_text(encoding="utf-8"))
            if isinstance(data, dict) and {"dataset_id", "name", "description", "warehouses", "orders", "skus"}.issubset(data.keys()):
                upsert_dataset(db_path, data)
        except (OSError, ValueError, TypeError, KeyError, sqlite3.Error):
            continue


def list_datasets(db_path: Path) -> list[dict[str, Any]]:
    with get_connection(db_path) as conn:
        rows = conn.execute(
            """
            SELECT dataset_id, name, policy, num_warehouses, num_orders, num_skus
            FROM datasets
            ORDER BY dataset_id ASC
            """
        ).fetchall()
    return [dict(row) for row in rows]


def get_dataset_by_id(db_path: Path, dataset_id: str) -> dict[str, Any] | None:
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT payload_json FROM datasets WHERE dataset_id = ?",
            (dataset_id,),
        ).fetchone()
    if row is None:
        return None
    return json.loads(row["payload_json"])


def save_run(db_path: Path, run_payload: dict[str, Any], parameters: dict[str, Any]) -> None:
    with get_connection(db_path) as conn:
        conn.execute(
            """
            INSERT INTO allocation_runs (
                run_id, dataset_id, policy, algorithm, status, termination_reason,
                parameters_json, summary_json, warehouse_utilization_json,
                diagnostics_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                run_payload["run_id"],
                run_payload.get("dataset_id"),
                run_payload.get("policy", "A"),
                run_payload["algorithm"],
                run_payload["status"],
                run_payload["termination_reason"],
                json.dumps(parameters, ensure_ascii=False),
                json.dumps(run_payload.get("summary", {}), ensure_ascii=False),
                json.dumps(run_payload.get("warehouse_utilization", []), ensure_ascii=False),
                json.dumps(run_payload.get("diagnostics", {}), ensure_ascii=False),
                utc_now_iso(),
            ),
        )
        allocations = run_payload.get("allocations", [])
        if allocations:
            conn.executemany(
                """
                INSERT INTO allocation_results (run_id, order_id, warehouse_id, shipping_cost)
                VALUES (?, ?, ?, ?)
                """,
                [
                    (
                        run_payload["run_id"],
                        item["order_id"],
                        item["warehouse_id"],
                        float(item["shipping_cost"]),
                    )
                    for item in allocations
                ],
            )


def list_runs(
    db_path: Path,
    *,
    limit: int = 50,
    dataset_id: str | None = None,
) -> list[dict[str, Any]]:
    """Return stored allocation runs, newest first."""
    safe_limit = max(1, min(int(limit), 200))
    query = """
        SELECT rowid AS _rowid, run_id, dataset_id, policy, algorithm, status,
               termination_reason, parameters_json, summary_json, created_at
        FROM allocation_runs
    """
    params: list[Any] = []
    if dataset_id:
        query += " WHERE dataset_id = ?"
        params.append(dataset_id)
    query += " ORDER BY created_at DESC, _rowid DESC LIMIT ?"
    params.append(safe_limit)
    with get_connection(db_path) as conn:
        rows = conn.execute(query, params).fetchall()
    items: list[dict[str, Any]] = []
    for row in rows:
        summary = json.loads(row["summary_json"])
        items.append({
            "run_id": row["run_id"],
            "dataset_id": row["dataset_id"],
            "policy": row["policy"],
            "algorithm": row["algorithm"],
            "status": row["status"],
            "termination_reason": row["termination_reason"],
            "parameters": json.loads(row["parameters_json"]),
            "summary": summary,
            "shipping_cost": summary.get("shipping_cost"),
            "assigned_orders": summary.get("assigned_orders"),
            "total_orders": summary.get("total_orders"),
            "solve_time_seconds": summary.get("solve_time_seconds"),
            "created_at": row["created_at"],
        })
    return items


def get_run(db_path: Path, run_id: str) -> dict[str, Any] | None:
    """Return one stored run with its allocations, or ``None`` if absent."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            """
            SELECT run_id, dataset_id, policy, algorithm, status, termination_reason,
                   parameters_json, summary_json, warehouse_utilization_json,
                   diagnostics_json, created_at
            FROM allocation_runs
            WHERE run_id = ?
            """,
            (run_id,),
        ).fetchone()
        if row is None:
            return None
        allocation_rows = conn.execute(
            """
            SELECT order_id, warehouse_id, shipping_cost
            FROM allocation_results
            WHERE run_id = ?
            ORDER BY order_id ASC
            """,
            (run_id,),
        ).fetchall()
    return {
        "run_id": row["run_id"],
        "dataset_id": row["dataset_id"],
        "policy": row["policy"],
        "algorithm": row["algorithm"],
        "status": row["status"],
        "termination_reason": row["termination_reason"],
        "parameters": json.loads(row["parameters_json"]),
        "summary": json.loads(row["summary_json"]),
        "warehouse_utilization": json.loads(row["warehouse_utilization_json"]),
        "allocations": [
            {
                "order_id": item["order_id"],
                "warehouse_id": item["warehouse_id"],
                "shipping_cost": item["shipping_cost"],
            }
            for item in allocation_rows
        ],
        "diagnostics": json.loads(row["diagnostics_json"]),
        "created_at": row["created_at"],
    }
