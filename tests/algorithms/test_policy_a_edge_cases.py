"""Policy A edge-case and regression tests for the optimization engine."""

import copy
import importlib
import itertools
from types import SimpleNamespace

import numpy as np
import pytest

from logimind.algorithms import optimize
from logimind.algorithms.result import verify


def make_dataset(**overrides):
    data = {
        "schema_version": "1.0",
        "dataset_id": "edge-test",
        "name": "Edge Test",
        "description": "Minimal valid Policy A dataset for regression tests.",
        "policy": "A",
        "skus": [{"sku_id": "SKU-A", "name": "Product A"}],
        "warehouses": [
            {
                "warehouse_id": "WH-01",
                "name": "Warehouse 1",
                "capacity_orders": 1,
                "inventory": {"SKU-A": 5},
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
    data.update(overrides)
    return data


def test_single_order_single_warehouse_optimal():
    dataset = make_dataset()
    result = optimize(dataset, "MILP")
    assert result["status"] == "OPTIMAL"
    assert result["summary"]["shipping_cost"] == 4.0
    assert result["summary"]["objective_value"] == 4.0
    assert result["summary"]["assigned_orders"] == 1
    assert result["allocations"] == [
        {"order_id": "ORD-001", "warehouse_id": "WH-01", "shipping_cost": 4.0}
    ]
    assert result["warehouse_utilization"][0]["utilization_pct"] == 100.0
    assert result["diagnostics"]["remaining_stock"] == {"WH-01": {"SKU-A": 3}}


def test_empty_dataset_is_validation_error_not_crash():
    dataset = make_dataset(skus=[], warehouses=[], orders=[])
    result = optimize(dataset, "MILP")
    assert result["status"] == "ERROR"
    assert result["termination_reason"] == "VALIDATION_ERROR"
    assert result["summary"]["shipping_cost"] is None
    assert result["allocations"] == []
    assert result["diagnostics"]["errors"]


def test_zero_capacity_is_infeasible():
    dataset = make_dataset()
    dataset["warehouses"][0]["capacity_orders"] = 0
    result = optimize(dataset, "MILP")
    assert result["status"] == "INFEASIBLE"
    assert result["termination_reason"] == "NO_ELIGIBLE_WAREHOUSE"
    assert result["summary"]["shipping_cost"] is None
    assert result["allocations"] == []


def test_insufficient_inventory_is_infeasible():
    dataset = make_dataset()
    dataset["warehouses"][0]["inventory"]["SKU-A"] = 1
    result = optimize(dataset, "MILP")
    assert result["status"] == "INFEASIBLE"
    assert result["summary"]["shipping_cost"] is None


def test_missing_route_is_infeasible():
    dataset = make_dataset()
    dataset["orders"][0]["shipping_costs"] = {}
    result = optimize(dataset, "MILP")
    assert result["status"] == "INFEASIBLE"
    assert result["summary"]["shipping_cost"] is None


@pytest.mark.parametrize(
    "mutate",
    [
        lambda d: d["orders"][0]["items"].update({"SKU-UNKNOWN": 1}),
        lambda d: d["skus"].append({"sku_id": "SKU-A", "name": "Duplicate"}),
        lambda d: d["warehouses"].append(copy.deepcopy(d["warehouses"][0])),
        lambda d: d["orders"].append(copy.deepcopy(d["orders"][0])),
        lambda d: d["orders"][0]["items"].update({"SKU-A": 0}),
        lambda d: d["orders"][0]["items"].update({"SKU-A": -2}),
        lambda d: d["orders"][0]["shipping_costs"].update({"WH-01": -1.0}),
        lambda d: d["orders"][0]["shipping_costs"].update({"WH-01": float("nan")}),
        lambda d: d["warehouses"][0].update({"capacity_orders": -1}),
        lambda d: d["warehouses"][0]["inventory"].update({"SKU-A": -1}),
        lambda d: d.update({"policy": "B"}),
    ],
)
def test_invalid_inputs_return_validation_error(mutate):
    dataset = make_dataset()
    mutate(dataset)
    result = optimize(dataset, "MILP")
    assert result["status"] == "ERROR"
    assert result["termination_reason"] == "VALIDATION_ERROR"
    assert result["summary"]["shipping_cost"] is None
    assert result["allocations"] == []


def test_non_object_dataset_returns_validation_error():
    result = optimize(["not", "a", "dataset"], "MILP")
    assert result["status"] == "ERROR"
    assert result["termination_reason"] == "VALIDATION_ERROR"


def test_infeasible_dataset_has_null_cost_and_no_partial_allocation():
    dataset = make_dataset(
        warehouses=[
            {
                "warehouse_id": "WH-01",
                "name": "Warehouse 1",
                "capacity_orders": 1,
                "inventory": {"SKU-A": 5},
            },
            {
                "warehouse_id": "WH-02",
                "name": "Warehouse 2",
                "capacity_orders": 1,
                "inventory": {"SKU-A": 5},
            },
        ],
        orders=[
            {
                "order_id": "ORD-001",
                "items": {"SKU-A": 1},
                "shipping_costs": {"WH-01": 1.0, "WH-02": 2.0},
            },
            {
                "order_id": "ORD-002",
                "items": {"SKU-A": 1},
                "shipping_costs": {"WH-01": 1.0, "WH-02": 2.0},
            },
            {
                "order_id": "ORD-003",
                "items": {"SKU-A": 1},
                "shipping_costs": {"WH-01": 1.0, "WH-02": 2.0},
            },
        ],
    )
    result = optimize(dataset, "MILP")
    assert result["status"] == "INFEASIBLE"
    assert result["summary"]["shipping_cost"] is None
    assert result["summary"]["objective_value"] is None
    assert result["summary"]["assigned_orders"] == 0
    assert result["allocations"] == []
    assert result["diagnostics"]["remaining_stock"] is None


def test_multiple_optimal_solutions_are_accepted():
    dataset = make_dataset(
        warehouses=[
            {
                "warehouse_id": "WH-01",
                "name": "W1",
                "capacity_orders": 1,
                "inventory": {"SKU-A": 1},
            },
            {
                "warehouse_id": "WH-02",
                "name": "W2",
                "capacity_orders": 1,
                "inventory": {"SKU-A": 1},
            },
        ],
        orders=[
            {
                "order_id": "ORD-001",
                "items": {"SKU-A": 1},
                "shipping_costs": {"WH-01": 10.0, "WH-02": 10.0},
            },
            {
                "order_id": "ORD-002",
                "items": {"SKU-A": 1},
                "shipping_costs": {"WH-01": 10.0, "WH-02": 10.0},
            },
        ],
    )
    result = optimize(dataset, "MILP")
    assert result["status"] == "OPTIMAL"
    assert result["summary"]["shipping_cost"] == 20.0
    assignments = {a["order_id"]: a["warehouse_id"] for a in result["allocations"]}
    assert len(assignments) == 2
    assert len(set(assignments.values())) == 2


def test_baseline_failure_is_not_infeasibility_proof():
    dataset = make_dataset(
        warehouses=[
            {
                "warehouse_id": "K1",
                "name": "K1",
                "capacity_orders": 1,
                "inventory": {"X": 1, "Y": 1},
            },
            {
                "warehouse_id": "K2",
                "name": "K2",
                "capacity_orders": 1,
                "inventory": {"X": 1, "Y": 0},
            },
        ],
        skus=[{"sku_id": "X", "name": "X"}, {"sku_id": "Y", "name": "Y"}],
        orders=[
            {
                "order_id": "A",
                "items": {"X": 1},
                "shipping_costs": {"K1": 1.0, "K2": 2.0},
            },
            {
                "order_id": "B",
                "items": {"Y": 1},
                "shipping_costs": {"K1": 1.0, "K2": 3.0},
            },
        ],
    )
    baseline = optimize(dataset, "BASELINE")
    assert baseline["status"] == "NO_SOLUTION_FOUND"
    assert baseline["termination_reason"] == "BASELINE_FAILED"
    assert baseline["summary"]["shipping_cost"] is None
    assert baseline["allocations"] == []
    assert baseline["diagnostics"]["failed_order_id"] == "B"
    assert baseline["diagnostics"]["temporary_assignments"] == {"A": "K1"}

    milp_result = optimize(dataset, "MILP")
    assert milp_result["status"] == "OPTIMAL"
    assert milp_result["summary"]["shipping_cost"] == 3.0


def test_baseline_sorts_order_ids_and_warehouse_ids_deterministically():
    dataset = make_dataset(
        warehouses=[
            {
                "warehouse_id": "WH-B",
                "name": "B",
                "capacity_orders": 2,
                "inventory": {"SKU-A": 10},
            },
            {
                "warehouse_id": "WH-A",
                "name": "A",
                "capacity_orders": 2,
                "inventory": {"SKU-A": 10},
            },
        ],
        orders=[
            {
                "order_id": "O2",
                "items": {"SKU-A": 1},
                "shipping_costs": {"WH-A": 1.0, "WH-B": 1.0},
            },
            {
                "order_id": "O10",
                "items": {"SKU-A": 1},
                "shipping_costs": {"WH-A": 1.0, "WH-B": 1.0},
            },
        ],
    )
    result = optimize(dataset, "BASELINE")
    assert result["status"] == "FEASIBLE"
    assert [a["order_id"] for a in result["allocations"]] == ["O10", "O2"]
    assert {a["warehouse_id"] for a in result["allocations"]} == {"WH-A"}


def test_invalid_algorithm_and_time_limit_return_error():
    dataset = make_dataset()
    assert optimize(dataset, "UNKNOWN")["status"] == "ERROR"
    assert optimize(dataset, "MILP", time_limit=0)["status"] == "ERROR"
    assert optimize(dataset, "MILP", time_limit=-1)["status"] == "ERROR"
    assert optimize(dataset, "MILP", time_limit=True)["status"] == "ERROR"
    assert optimize(dataset, "MILP", time_limit=float("inf"))["status"] == "ERROR"


def test_timeout_without_solution_is_no_solution_found(small, monkeypatch):
    solver = importlib.import_module("logimind.algorithms.milp.solver")
    monkeypatch.setattr(
        solver,
        "milp",
        lambda **kwargs: SimpleNamespace(status=1, x=None, message="Time limit reached"),
    )
    result = optimize(small, "MILP")
    assert result["status"] == "NO_SOLUTION_FOUND"
    assert result["termination_reason"] == "TIME_LIMIT"
    assert result["summary"]["shipping_cost"] is None
    assert result["allocations"] == []


def test_timeout_with_incumbent_is_feasible(small, monkeypatch):
    solver = importlib.import_module("logimind.algorithms.milp.solver")

    def fake_milp(**kwargs):
        n = len(kwargs["c"])
        # Build a complete feasible incumbent by assigning each order through the baseline.
        baseline = optimize(small, "BASELINE")
        assignments = {a["order_id"]: a["warehouse_id"] for a in baseline["allocations"]}
        x = np.zeros(n, dtype=float)
        from logimind.algorithms.baseline.allocator import candidates

        pairs = candidates(small)
        for idx, (order, warehouse) in enumerate(pairs):
            if assignments.get(order["order_id"]) == warehouse["warehouse_id"]:
                x[idx] = 1.0
        return SimpleNamespace(
            status=1,
            x=x,
            message="Time limit reached with incumbent",
            mip_gap=0.1,
            mip_dual_bound=1.0,
        )

    monkeypatch.setattr(solver, "milp", fake_milp)
    result = optimize(small, "MILP")
    assert result["status"] == "FEASIBLE"
    assert result["termination_reason"] == "TIME_LIMIT"
    assert result["summary"]["shipping_cost"] == 12.0
    assert len(result["allocations"]) == 3


def test_solver_error_statuses_are_mapped_to_error(small, monkeypatch):
    solver = importlib.import_module("logimind.algorithms.milp.solver")
    monkeypatch.setattr(
        solver,
        "milp",
        lambda **kwargs: SimpleNamespace(status=3, x=None, message="Unbounded"),
    )
    result = optimize(small, "MILP")
    assert result["status"] == "ERROR"
    assert result["termination_reason"] == "SOLVER_ERROR"


def test_fractional_or_missing_solver_solution_is_invalid(small, monkeypatch):
    solver = importlib.import_module("logimind.algorithms.milp.solver")
    monkeypatch.setattr(
        solver,
        "milp",
        lambda **kwargs: SimpleNamespace(
            status=0, x=np.full(len(_pairs(kwargs)), 0.5), message="fractional"
        ),
    )
    result = optimize(small, "MILP")
    assert result["status"] == "ERROR"
    assert result["termination_reason"] == "INVALID_SOLUTION"

    monkeypatch.setattr(
        solver,
        "milp",
        lambda **kwargs: SimpleNamespace(status=0, x=None, message="missing"),
    )
    result = optimize(small, "MILP")
    assert result["status"] == "ERROR"
    assert result["termination_reason"] == "INVALID_SOLUTION"


def _pairs(kwargs):
    return kwargs["c"]


def test_large_feasible_input_still_solves_optimally():
    from scripts.generate_dataset import generate_dataset

    dataset = generate_dataset(num_warehouses=4, num_orders=15, num_skus=5, seed=4242)
    result = optimize(dataset, "MILP", time_limit=10.0)
    assert result["status"] == "OPTIMAL"
    assert result["summary"]["assigned_orders"] == 15
    assignments = {a["order_id"]: a["warehouse_id"] for a in result["allocations"]}
    verify(dataset, assignments)
    assert result["summary"]["shipping_cost"] == verify(dataset, assignments)[1]


@pytest.mark.parametrize("seed", [11, 22, 33])
def test_milp_matches_exhaustive_optimum_on_random_small_instances(seed):
    import random

    rng = random.Random(seed)
    num_warehouses = rng.randint(1, 3)
    num_orders = rng.randint(1, 4)
    num_skus = rng.randint(1, 3)
    skus = [{"sku_id": f"S{i}", "name": f"S{i}"} for i in range(num_skus)]
    warehouses = [
        {
            "warehouse_id": f"W{j}",
            "name": f"W{j}",
            "capacity_orders": rng.randint(0, 3),
            "inventory": {f"S{i}": rng.randint(0, 4) for i in range(num_skus)},
        }
        for j in range(num_warehouses)
    ]
    orders = []
    for i in range(num_orders):
        selected = rng.sample(range(num_skus), rng.randint(1, num_skus))
        orders.append({
            "order_id": f"O{i}",
            "items": {f"S{k}": rng.randint(1, 3) for k in selected},
            "shipping_costs": {
                f"W{j}": round(rng.uniform(0, 20), 2)
                for j in range(num_warehouses)
                if rng.random() < 0.8
            },
        })
    dataset = make_dataset(
        dataset_id=f"random-{seed}",
        skus=skus,
        warehouses=warehouses,
        orders=orders,
    )
    best = None
    warehouse_ids = [w["warehouse_id"] for w in warehouses]
    for assignment in itertools.product(warehouse_ids, repeat=num_orders):
        candidate = {o["order_id"]: j for o, j in zip(orders, assignment)}
        try:
            _, cost, _, _ = verify(dataset, candidate)
        except ValueError:
            continue
        best = cost if best is None else min(best, cost)

    result = optimize(dataset, "MILP")
    if best is None:
        assert result["status"] == "INFEASIBLE"
        assert result["summary"]["shipping_cost"] is None
    else:
        assert result["status"] == "OPTIMAL"
        assert result["summary"]["shipping_cost"] == pytest.approx(best)


def test_verify_rejects_extra_missing_and_constraint_violations():
    dataset = make_dataset(
        warehouses=[
            {
                "warehouse_id": "WH-01",
                "name": "W1",
                "capacity_orders": 1,
                "inventory": {"SKU-A": 5},
            }
        ],
        orders=[
            {
                "order_id": "ORD-001",
                "items": {"SKU-A": 2},
                "shipping_costs": {"WH-01": 4.0},
            }
        ],
    )
    with pytest.raises(ValueError):
        verify(dataset, {})
    with pytest.raises(ValueError):
        verify(dataset, {"ORD-001": "WH-01", "ORD-999": "WH-01"})
    with pytest.raises(ValueError):
        verify(dataset, {"ORD-001": "WH-999"})

    dataset["orders"][0]["items"]["SKU-A"] = 6
    with pytest.raises(ValueError):
        verify(dataset, {"ORD-001": "WH-01"})
