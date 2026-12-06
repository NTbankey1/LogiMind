from pathlib import Path
import os

REPO_ROOT = Path(__file__).resolve().parents[3]
DATA_SAMPLES_DIR = REPO_ROOT / "data" / "samples"
DATASET_SCHEMA_PATH = REPO_ROOT / "data" / "schema" / "dataset.schema.json"
DEFAULT_DB_PATH = REPO_ROOT / "data" / "logimind_backend.sqlite3"


def get_db_path() -> Path:
    env_path = os.getenv("LOGIMIND_DB_PATH")
    return Path(env_path) if env_path else DEFAULT_DB_PATH