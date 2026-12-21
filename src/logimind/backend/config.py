import math
import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATA_SAMPLES_DIR = REPO_ROOT / "data" / "samples"
DATA_REAL_WORLD_DIR = REPO_ROOT / "data" / "real_world"
DATA_REAL_WORLD_DIRS = (DATA_REAL_WORLD_DIR, DATA_REAL_WORLD_DIR / "olist")
DATASET_SCHEMA_PATH = REPO_ROOT / "data" / "schema" / "dataset.schema.json"
DEFAULT_DB_PATH = REPO_ROOT / "data" / "logimind_backend.sqlite3"

DEFAULT_SOLVER_TIME_LIMIT_SECONDS = 30.0
DEFAULT_MAX_SOLVER_TIME_LIMIT_SECONDS = 300.0
DEFAULT_MAX_REQUEST_BODY_BYTES = 1024 * 1024
DEFAULT_MAX_DATASET_WAREHOUSES = 100
DEFAULT_MAX_DATASET_ORDERS = 1000
DEFAULT_MAX_DATASET_SKUS = 200


def get_db_path() -> Path:
    env_path = os.getenv("LOGIMIND_DB_PATH")
    return Path(env_path) if env_path else DEFAULT_DB_PATH


def _positive_float_env(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None:
        return default
    try:
        value = float(raw)
    except ValueError:
        return default
    if not math.isfinite(value) or value <= 0:
        return default
    return value


def _positive_int_env(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None:
        return default
    try:
        value = int(raw)
    except ValueError:
        return default
    if value <= 0:
        return default
    return value


def get_max_solver_time_limit_seconds() -> float:
    return _positive_float_env(
        "LOGIMIND_MAX_SOLVER_TIME_LIMIT_SECONDS",
        DEFAULT_MAX_SOLVER_TIME_LIMIT_SECONDS,
    )


def get_default_solver_time_limit_seconds() -> float:
    default = _positive_float_env(
        "LOGIMIND_DEFAULT_SOLVER_TIME_LIMIT_SECONDS",
        DEFAULT_SOLVER_TIME_LIMIT_SECONDS,
    )
    return min(default, get_max_solver_time_limit_seconds())


def get_max_request_body_bytes() -> int:
    return _positive_int_env(
        "LOGIMIND_MAX_REQUEST_BODY_BYTES",
        DEFAULT_MAX_REQUEST_BODY_BYTES,
    )


def get_max_dataset_warehouses() -> int:
    return _positive_int_env(
        "LOGIMIND_MAX_DATASET_WAREHOUSES",
        DEFAULT_MAX_DATASET_WAREHOUSES,
    )


def get_max_dataset_orders() -> int:
    return _positive_int_env(
        "LOGIMIND_MAX_DATASET_ORDERS",
        DEFAULT_MAX_DATASET_ORDERS,
    )


def get_max_dataset_skus() -> int:
    return _positive_int_env(
        "LOGIMIND_MAX_DATASET_SKUS",
        DEFAULT_MAX_DATASET_SKUS,
    )
