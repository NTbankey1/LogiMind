import importlib.util
from functools import lru_cache
from math import isfinite
from pathlib import Path
from time import perf_counter

from .baseline.greedy import solve as greedy
from .milp.solver import solve as milp_solve
from .result import result


@lru_cache(maxsize=1)
def _tv2_validator():
    """Load the canonical TV2 validator from the repository checkout once."""
    repo_root = Path(__file__).resolve().parents[3]
    candidates = [
        repo_root / "scripts" / "validate_dataset.py",
        Path.cwd() / "scripts" / "validate_dataset.py",
    ]
    for candidate in candidates:
        if candidate.is_file():
            spec = importlib.util.spec_from_file_location("tv2_validator", candidate)
            if spec is None or spec.loader is None:
                continue
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            return module
    raise RuntimeError(
        "Canonical validator scripts/validate_dataset.py was not found; "
        "run LogiMind from a repository checkout or install it in editable mode."
    )


def validate_dataset(dataset):
    """Validate a dataset with the canonical TV2 schema/semantic validator.

    Returns ``(is_valid, errors)`` and never raises for malformed input.
    """
    try:
        validator = _tv2_validator()
        return validator.validate_dataset_data(dataset)
    except Exception as exc:  # noqa: BLE001  # pragma: no cover - defensive boundary
        return False, [f"Dataset validator unavailable: {exc}"]


def optimize(dataset, algorithm="MILP", time_limit=30.0, *, time_limit_seconds=None):
    """Accept a canonical Policy A dataset and return the API result payload."""
    start = perf_counter()
    algorithm = str(algorithm).upper()
    try:
        if algorithm not in ("BASELINE", "MILP"):
            raise ValueError("Unknown algorithm")
        limit = time_limit if time_limit_seconds is None else time_limit_seconds
        if (
            isinstance(limit, bool)
            or not isinstance(limit, (int, float))
            or not isfinite(limit)
            or limit <= 0
        ):
            raise ValueError("Invalid time limit")
        valid, errors = validate_dataset(dataset)
        if not valid:
            return result(
                dataset,
                algorithm,
                "ERROR",
                "VALIDATION_ERROR",
                perf_counter() - start,
                errors=errors,
            )
        return greedy(dataset) if algorithm == "BASELINE" else milp_solve(dataset, limit)
    except Exception as exc:  # noqa: BLE001 - solver/validator boundary returns structured error
        return result(
            dataset,
            algorithm,
            "ERROR",
            "EXECUTION_ERROR",
            perf_counter() - start,
            message=str(exc),
        )
