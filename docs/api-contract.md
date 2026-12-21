# API Contract Specification: LogiMind

> **Status:** Policy A aligned and implemented, including real-world datasets, constraint preview, What-If simulation and benchmark suite endpoints (verified 2026-12-22). Implementation: `src/logimind/backend/api.py`, `services.py`, `db.py`, `config.py`; contract tests: `tests/test_backend_api.py`, `tests/integration/test_backend_extended.py`, `tests/integration/test_health_checks.py`, `tests/integration/test_resource_limits.py`, `tests/e2e/test_e2e_workflow.py`.
> **Base URL:** `/api/v1`
> **Format:** `application/json`
> **Canonical dataset contract:** [`data/schema/dataset.schema.json`](../data/schema/dataset.schema.json) and [`docs/data-dictionary.md`](data-dictionary.md)

This is the **only** API data contract. It must not introduce fields that are
absent from the canonical Policy A schema.

---

## 1. Scope and protocol

This contract defines:

- **TV4 → TV5:** request/response payloads for dataset listing and allocation runs.
- **TV5 → TV3:** the solver input (`dataset`) and solver result (`status`,
  `allocations`, metrics).

All timestamps are ISO 8601 UTC. Shipping costs are finite, non-negative numbers;
currency units are dataset-defined but must be consistent within a dataset.

### Policy A rules enforced by this contract

1. Every order is assigned to exactly one warehouse.
2. Every order is fulfilled completely.
3. Split shipments are not allowed.
4. Unassigned orders are not allowed.
5. There is no split penalty, unassigned penalty, or handling cost.
6. Warehouse capacity is measured in **orders** (`capacity_orders`).
7. Inventory is tracked **per SKU** at each warehouse.
8. The objective is total shipping cost.
9. A structurally valid dataset may be mathematically infeasible.
10. `INFEASIBLE` may only be reported with a proof (exhaustive search or solver
    infeasibility certificate). A timeout without a solution is
    `NO_SOLUTION_FOUND`, not `INFEASIBLE`.

---

## 2. Canonical dataset payload

A dataset request body or stored dataset must validate against
[`data/schema/dataset.schema.json`](../data/schema/dataset.schema.json):

| Entity | Fields used by the API |
| :--- | :--- |
| Dataset | `schema_version`, `dataset_id`, `name`, `description`, `policy`, `skus`, `warehouses`, `orders`, optional `metadata` |
| SKU | `sku_id`, `name` |
| Warehouse | `warehouse_id`, `name`, `capacity_orders`, `inventory` (`sku_id → integer stock ≥ 0`) |
| Order | `order_id`, `items` (`sku_id → positive integer`), `shipping_costs` (`warehouse_id → finite cost ≥ 0`) |

**Capacity unit:** `capacity_orders` is a number of orders, never item units.
**Inventory:** every warehouse must declare every SKU; missing keys are invalid,
zero means unavailable.
**Routes:** an omitted warehouse key in `shipping_costs` means the route is
unavailable; it is not a zero cost.

### 2.1 Inline dataset example

```json
{
  "schema_version": "1.0",
  "dataset_id": "sample-small",
  "name": "Small Feasible Benchmark",
  "description": "2 warehouses, 3 orders, 2 SKUs",
  "policy": "A",
  "skus": [
    { "sku_id": "SKU-A", "name": "Product Alpha" },
    { "sku_id": "SKU-B", "name": "Product Beta" }
  ],
  "warehouses": [
    {
      "warehouse_id": "WH-01",
      "name": "Warehouse North",
      "capacity_orders": 2,
      "inventory": { "SKU-A": 10, "SKU-B": 5 }
    },
    {
      "warehouse_id": "WH-02",
      "name": "Warehouse South",
      "capacity_orders": 2,
      "inventory": { "SKU-A": 5, "SKU-B": 10 }
    }
  ],
  "orders": [
    {
      "order_id": "ORD-001",
      "items": { "SKU-A": 2, "SKU-B": 1 },
      "shipping_costs": { "WH-01": 4.0, "WH-02": 8.0 }
    },
    {
      "order_id": "ORD-002",
      "items": { "SKU-A": 3 },
      "shipping_costs": { "WH-01": 5.0, "WH-02": 7.0 }
    },
    {
      "order_id": "ORD-003",
      "items": { "SKU-B": 4 },
      "shipping_costs": { "WH-01": 9.0, "WH-02": 3.0 }
    }
  ]
}
```

---

## 3. Standard response and error envelopes

### Success envelope

```json
{
  "success": true,
  "data": { },
  "message": "Operation completed successfully",
  "timestamp": "2026-11-11T08:00:00Z"
}
```

### Error envelope

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dataset failed Policy A validation",
    "details": [
      { "field": "warehouses[0].inventory.SKU-B", "issue": "Missing inventory entry" }
    ]
  },
  "timestamp": "2026-11-11T08:00:00Z"
}
```

Error and outcome codes:

| Code | Meaning | HTTP |
| :--- | :--- | :--- |
| `VALIDATION_ERROR` | Request or dataset violates the canonical schema/semantic rules or configured limits. | `400` |
| `NOT_FOUND` | The requested dataset or run id does not exist in the detail/history endpoint. | `404` |
| `PAYLOAD_TOO_LARGE` | Request body exceeds the configured byte limit. | `413` |
| `SERVICE_UNAVAILABLE` | Health/readiness check failed because a dependency (SQLite) is unavailable. | `503` |
| `INFEASIBLE` | Valid dataset; no complete Policy A allocation exists, **proven**. | `422` |
| `SOLVER_ERROR` | Solver/model execution failed unexpectedly. | `500` |
| `NO_SOLUTION_FOUND` | Search stopped (for example timeout or greedy baseline failure) without a complete solution and without an infeasibility proof. Returned as a normal run status, not an error envelope. | `200` |

---

## 4. Endpoints

### 4.1 Health endpoints

`GET /api/v1/health/live` — liveness probe; it does not touch SQLite. Returns
`200` while the application process is running:

```json
{
  "success": true,
  "data": {
    "status": "UP",
    "version": "0.1.0",
    "solver_backend": "logimind.algorithms",
    "liveness": "UP"
  },
  "timestamp": "2026-11-11T08:00:00Z"
}
```

`GET /api/v1/health/ready` — readiness probe; performs a lightweight read-only
SQLite query checking the required tables and migration state. Returns `200`
with `status: "READY"`, `readiness: "READY"`, and `database: "connected"`.
If the database file is missing, corrupt, or not initialized, returns `503`
with error code `SERVICE_UNAVAILABLE` and
`details: [{ "field": "database", "issue": "..." }]`.

`GET /api/v1/health` — backward-compatible aggregate endpoint. On success it
returns `200`:

```json
{
  "success": true,
  "data": {
    "status": "UP",
    "version": "0.1.0",
    "solver_backend": "logimind.algorithms",
    "database": "connected",
    "liveness": "UP",
    "readiness": "READY",
    "policy": "A",
    "solver_engine": "logimind.algorithms (SciPy/HiGHS)",
    "datasets_count": 18,
    "runs_count": 0
  },
  "timestamp": "2026-11-11T08:00:00Z"
}
```

If the database check fails, it returns `503 SERVICE_UNAVAILABLE`. Database
status reflects an actual SQLite read-only query, not mere file existence.

### 4.2 `GET /api/v1/datasets`

Lists stored canonical datasets. Response items contain metadata only; use the
detail endpoint for the full dataset. On startup the backend seeds all committed
canonical datasets: 10 synthetic fixtures (`data/samples/`) plus 4 UCI Online
Retail and 4 Olist real-world-derived datasets (`data/real_world/` and
`data/real_world/olist/`), for 18 total.

```json
{
  "success": true,
  "data": [
    {
      "dataset_id": "sample-small",
      "name": "Small Feasible Benchmark",
      "description": "Small feasible Policy A benchmark fixture",
      "policy": "A",
      "schema_version": "1.0",
      "num_warehouses": 2,
      "num_orders": 3,
      "num_skus": 2,
      "total_capacity": 4,
      "dataset_kind": "BENCHMARK",
      "is_synthetic": true,
      "seed": 20261111,
      "generator": "scripts/generate_dataset.py",
      "source": "Synthetic repository fixture",
      "source_license": "MIT License",
      "is_derived": false,
      "scenario_type": "synthetic_fixture",
      "currency": "VND"
    }
  ],
  "timestamp": "2026-11-11T08:00:00Z"
}
```

`dataset_kind` is one of `BENCHMARK`, `EDGE_CASE`, `INFEASIBLE` or `REAL_WORLD`.
Provenance fields (`source`, `source_license`, `is_derived`, `scenario_type`,
`currency`) are `null` for custom inline datasets without metadata. Costs are
displayed in the dataset currency (`VND` for synthetic fixtures, `GBP` for UCI,
`BRL` for Olist).

### 4.3 `GET /api/v1/datasets/{dataset_id}`

Returns the full canonical dataset object from §2 plus derived UI metadata: `dataset_kind`, `is_synthetic`, and `constraint_preview`. `constraint_preview` is computed by `src/logimind/backend/constraints.py` and contains `total_orders`, `total_warehouses`, `total_skus`, `total_capacity`, `capacity_balance`, `capacity_shortage`, `sku_balance[]`, `order_diagnostics[]`, `orders_without_eligible_warehouse[]` and `global_causes[]` (codes: `GLOBAL_CAPACITY_SHORTAGE`, `GLOBAL_SKU_SHORTAGE`, `NO_ELIGIBLE_WAREHOUSE_FOR_ORDER`, `COMBINATORIAL_INFEASIBILITY`). These fields are diagnostics only and never change Policy A validation. An unknown `dataset_id` returns `404` with error code `NOT_FOUND`.

### 4.4 `POST /api/v1/allocations/run`

Exactly one of `dataset_id` or `dataset` is required.

**Request with a stored dataset:**

```json
{
  "dataset_id": "sample-small",
  "algorithm": "MILP",
  "parameters": {
    "time_limit_seconds": 60,
    "seed": 20261111
  }
}
```

**Request with an inline canonical dataset:**

```json
{
  "dataset": { "schema_version": "1.0", "dataset_id": "inline-example", "name": "Inline Policy A Example", "description": "Single warehouse, single order", "policy": "A", "skus": [{ "sku_id": "SKU-A", "name": "Product Alpha" }], "warehouses": [{ "warehouse_id": "WH-01", "name": "Warehouse North", "capacity_orders": 1, "inventory": { "SKU-A": 10 } }], "orders": [{ "order_id": "ORD-001", "items": { "SKU-A": 2 }, "shipping_costs": { "WH-01": 4.0 } }] },
  "algorithm": "BASELINE",
  "parameters": {
    "time_limit_seconds": 30
  }
}
```

`dataset` must validate against the canonical schema. `algorithm` is
`BASELINE` or `MILP`. `parameters.time_limit_seconds` is a positive number
(default `30`, configurable server maximum); `null` or omitted means use the
configured default. `parameters.seed` is an optional integer used for
deterministic tie-breaking. There are no split, penalty, or handling parameters.

**Resource limits.** The backend enforces configurable limits (environment
variables; invalid values fall back to defaults):

| Setting | Environment variable | Default |
| :--- | :--- | :--- |
| Default solver time limit | `LOGIMIND_DEFAULT_SOLVER_TIME_LIMIT_SECONDS` | `30` |
| Maximum `parameters.time_limit_seconds` | `LOGIMIND_MAX_SOLVER_TIME_LIMIT_SECONDS` | `300` |
| Maximum request body bytes | `LOGIMIND_MAX_REQUEST_BODY_BYTES` | `1048576` (1 MiB) |
| Maximum warehouses per dataset | `LOGIMIND_MAX_DATASET_WAREHOUSES` | `100` |
| Maximum orders per dataset | `LOGIMIND_MAX_DATASET_ORDERS` | `1000` |
| Maximum SKUs per dataset | `LOGIMIND_MAX_DATASET_SKUS` | `200` |

Requests whose body exceeds the byte limit return HTTP `413` with
`PAYLOAD_TOO_LARGE` and `error.details[].field = "body"`. A time limit above
the configured maximum returns `400 VALIDATION_ERROR` with
`field = "parameters.time_limit_seconds"`. Inline and stored datasets whose
dimensions exceed a limit return `400 VALIDATION_ERROR` with fields such as
`dataset.orders`; values equal to a limit are accepted. The same checks apply to
`POST /api/v1/allocations/compare`.

**Successful response (`200 OK`):**

```json
{
  "success": true,
  "data": {
    "run_id": "run-20261111-001",
    "dataset_id": "sample-small",
    "policy": "A",
    "algorithm": "MILP",
    "status": "OPTIMAL",
    "termination_reason": "OPTIMALITY_PROVEN",
    "summary": {
      "total_orders": 3,
      "assigned_orders": 3,
      "unassigned_orders": 0,
      "shipping_cost": 12.0,
      "objective_value": 12.0,
      "solve_time_seconds": 0.12
    },
    "warehouse_utilization": [
      {
        "warehouse_id": "WH-01",
        "used_capacity_orders": 2,
        "capacity_orders": 2,
        "utilization_pct": 100.0
      },
      {
        "warehouse_id": "WH-02",
        "used_capacity_orders": 1,
        "capacity_orders": 2,
        "utilization_pct": 50.0
      }
    ],
    "allocations": [
      { "order_id": "ORD-001", "warehouse_id": "WH-01", "shipping_cost": 4.0 },
      { "order_id": "ORD-002", "warehouse_id": "WH-01", "shipping_cost": 5.0 },
      { "order_id": "ORD-003", "warehouse_id": "WH-02", "shipping_cost": 3.0 }
    ],
    "diagnostics": {
      "remaining_stock": { "WH-01": { "SKU-A": 5, "SKU-B": 4 }, "WH-02": { "SKU-A": 5, "SKU-B": 6 } },
      "solver_message": "Optimization terminated successfully.",
      "mip_gap": 0.0,
      "best_bound": 12.0
    },
    "created_at": "2026-12-22T08:00:00Z"
  },
  "timestamp": "2026-11-11T08:00:00Z"
}
```

Response rules:

- `allocations` has exactly one entry per order; each entry has exactly one
  `warehouse_id`.
- `summary.assigned_orders` equals `summary.total_orders` for any
  `OPTIMAL` or `FEASIBLE` result.
- `summary.shipping_cost` equals `summary.objective_value`; there is no
  handling cost or penalty component.
- `warehouse_utilization[].used_capacity_orders` counts orders, not units.
- There is no `is_split`, `lines[].fulfilled_by`, `split_orders_count`,
  `handling_cost`, or `split_penalty_cost`. `summary.unassigned_orders` (and the
  top-level field on run/compare summaries) is a derived diagnostic equal to
  `total_orders - assigned_orders`; it is not a decision variable and must be
  `0` for every complete solution.
- `diagnostics` contains algorithm-specific evidence: `remaining_stock` for
  successful runs; `errors` for validation failures; `failed_order_id` and
  `temporary_assignments` for `BASELINE_FAILED`; `solver_message`, `mip_gap`,
  and `best_bound` for MILP runs. Temporary baseline assignments are diagnostic
  only and are never exposed in `allocations`.
- A successful `/allocations/run` is persisted in SQLite (dataset upsert for a
  valid inline dataset, plus the run row and allocations). Validation failures
  are not persisted.

### 4.5 `POST /api/v1/allocations/compare`

Runs `BASELINE` and `MILP` on the identical canonical dataset.

**Request:**

```json
{
  "dataset_id": "sample-small",
  "parameters": { "time_limit_seconds": 60 }
}
```

**Response (`200 OK`):**

```json
{
  "success": true,
  "data": {
    "dataset_id": "sample-small",
    "policy": "A",
    "baseline": {
      "run_id": "run-0123456789ab",
      "status": "FEASIBLE",
      "termination_reason": "HEURISTIC_COMPLETE",
      "shipping_cost": 12.0,
      "assigned_orders": 3,
      "unassigned_orders": 0,
      "solve_time_seconds": 0.01,
      "created_at": "2026-12-22T08:00:00Z",
      "summary": { "total_orders": 3, "assigned_orders": 3, "unassigned_orders": 0, "shipping_cost": 12.0, "solve_time_seconds": 0.01 },
      "allocations": [
        { "order_id": "ORD-001", "warehouse_id": "WH-A", "shipping_cost": 4.0 }
      ],
      "warehouse_utilization": [],
      "diagnostics": {}
    },
    "milp": {
      "run_id": "run-ba9876543210",
      "status": "OPTIMAL",
      "termination_reason": "OPTIMALITY_PROVEN",
      "shipping_cost": 12.0,
      "assigned_orders": 3,
      "unassigned_orders": 0,
      "solve_time_seconds": 0.12,
      "created_at": "2026-12-22T08:00:00Z",
      "summary": { "total_orders": 3, "assigned_orders": 3, "unassigned_orders": 0, "shipping_cost": 12.0, "solve_time_seconds": 0.12 },
      "allocations": [
        { "order_id": "ORD-001", "warehouse_id": "WH-A", "shipping_cost": 4.0 }
      ],
      "warehouse_utilization": [],
      "diagnostics": { "solver_message": "Optimization terminated successfully.", "mip_gap": 0.0, "best_bound": 12.0 }
    },
    "comparison": {
      "cost_savings_absolute": 0.0,
      "cost_savings_pct": 0.0,
      "winner": "TIE"
    }
  },
  "timestamp": "2026-11-11T08:00:00Z"
}
```

Each side also mirrors the run payload: `summary`, `allocations`, and
`warehouse_utilization` carry the same shapes returned by
`POST /api/v1/allocations/run` for that algorithm, so clients can render the
per-order assignment without a second solver call.

`comparison.winner` is `MILP`, `BASELINE`, `TIE` or `NONE` (when neither side has a complete solution). When baseline cannot find a complete allocation, it returns `status: "NO_SOLUTION_FOUND"` with `termination_reason: "BASELINE_FAILED"` (never `INFEASIBLE`, because greedy failure is not proof). Comparison metrics are `null` when either side has no complete solution; no split metric is reported. Each side includes `created_at` and `unassigned_orders`.
Both runs (one `BASELINE`, one `MILP`) are persisted to SQLite and can be read
back through the runs endpoints below. An invalid inline or stored dataset
returns `400 VALIDATION_ERROR` without persisting anything.

The numbers above are illustrative for `sample-small`; on that fixture the
baseline and MILP can both reach 12.0. They are not a benchmark claim. TV6 owns
comparative performance evidence.

### 4.6 `GET /api/v1/runs`

Returns stored allocation runs, newest first. Query parameters:

- `dataset_id` (optional): filter by dataset id.
- `algorithm` (optional): filter by `BASELINE` or `MILP`; any other value returns `400 VALIDATION_ERROR`.
- `limit` (optional, default `50`, allowed `1..200`; invalid values return `400 VALIDATION_ERROR`).

Example item:

```json
{
  "run_id": "run-0123456789ab",
  "dataset_id": "sample-small",
  "policy": "A",
  "algorithm": "MILP",
  "status": "OPTIMAL",
  "termination_reason": "OPTIMALITY_PROVEN",
  "parameters": { "time_limit_seconds": 30 },
  "summary": {
    "total_orders": 3,
    "assigned_orders": 3,
    "shipping_cost": 12.0,
    "objective_value": 12.0,
    "solve_time_seconds": 0.01
  },
  "shipping_cost": 12.0,
  "assigned_orders": 3,
  "unassigned_orders": 0,
  "total_orders": 3,
  "warehouses_used": 2,
  "solve_time_seconds": 0.01,
  "created_at": "2026-12-21T08:00:00Z"
}
```

### 4.7 `GET /api/v1/runs/{run_id}`

Returns one stored run in full, including `parameters`, `summary`,
`warehouse_utilization`, `allocations`, `diagnostics`, and `created_at`. An
unknown `run_id` returns `404` with error code `NOT_FOUND`.


### 4.8 `POST /api/v1/allocations/simulate`

What-If simulation over a stored dataset. Request fields:

- `dataset_id` (required): stored canonical dataset id; unknown ids return `400 VALIDATION_ERROR` with field `dataset_id`.
- `time_limit_seconds` (optional): positive finite number, default `15`, clamped to `30`; invalid values return `400 VALIDATION_ERROR`.
- `capacity_overrides` (optional object): map `warehouse_id -> non-negative capacity_orders`.
- `disabled_warehouses` (optional array): warehouse ids whose capacity is set to `0`.

The endpoint runs original MILP, simulated MILP, and simulated Baseline on deep
copies of the dataset (Policy A rules unchanged) and returns:

```json
{
  "success": true,
  "data": {
    "dataset_id": "sample-small",
    "original_milp": { "...": "run payload" },
    "simulated_milp": { "...": "run payload" },
    "simulated_baseline": { "...": "run payload" },
    "original_total_capacity": 4,
    "simulated_total_capacity": 2,
    "delta_cost": null,
    "delta_pct": null,
    "rerouted_orders": [
      {
        "order_id": "ORD-001",
        "original_warehouse": "WH-01",
        "simulated_warehouse": "WH-02",
        "original_cost": 4.0,
        "simulated_cost": 5.0,
        "delta_cost": 1.0
      }
    ],
    "status_changed": true
  },
  "timestamp": "2026-12-22T08:00:00Z"
}
```

`delta_cost = simulated_milp.shipping_cost - original_milp.shipping_cost` and
`delta_pct` is relative to original cost; both are `null` when either side has no
complete solution. `rerouted_orders` is populated only when both MILP runs have
a complete solution, contains orders whose warehouse changed, and is sorted by
absolute `delta_cost` descending. Simulation runs are not persisted in SQLite.

### 4.9 `POST /api/v1/benchmarks/run-all`

Runs `BASELINE` and `MILP` (30-second time limit) for every stored dataset,
persisting each run, and returns:

```json
{
  "success": true,
  "data": {
    "total_datasets": 18,
    "executed_runs": 36,
    "rows": [
      {
        "dataset_id": "sample-small",
        "name": "Small Feasible Benchmark",
        "dataset_kind": "BENCHMARK",
        "num_orders": 3,
        "num_warehouses": 2,
        "num_skus": 2,
        "total_capacity": 4,
        "baseline_status": "FEASIBLE",
        "baseline_cost": 12.0,
        "baseline_time_seconds": 0.001,
        "milp_status": "OPTIMAL",
        "milp_cost": 12.0,
        "milp_time_seconds": 0.01,
        "savings_abs": 0.0,
        "savings_pct": 0.0,
        "winner": "TIE"
      }
    ]
  },
  "timestamp": "2026-12-22T08:00:00Z"
}
```

`winner` uses the same `MILP`/`BASELINE`/`TIE`/`NONE` semantics as compare.
`total_datasets` is the number of datasets processed, `executed_runs` is twice
that number.

---

## 5. Solver status semantics and timeout handling

| Status | Meaning | HTTP |
| :--- | :--- | :--- |
| `OPTIMAL` | A complete valid Policy A allocation was found and proven optimal. | `200` |
| `FEASIBLE` | A complete valid allocation was found, but optimality was not proven (for example, time limit reached). | `200` |
| `INFEASIBLE` | A valid dataset; no complete allocation exists, with a proof/certificate. | `422` |
| `NO_SOLUTION_FOUND` | Search stopped without a complete solution and without an infeasibility proof. **Never** report this as `INFEASIBLE`. | `200` |
| `ERROR` | Invalid input or unexpected execution failure. | `400` / `500` |

Timeout rules:

1. If the time limit is reached **after** a complete valid allocation is found,
   return `200` with `status: "FEASIBLE"` and
   `termination_reason: "TIME_LIMIT"`.
2. If the time limit is reached **without** a complete solution and without an
   infeasibility proof, return `200` with `status: "NO_SOLUTION_FOUND"` and an
   empty `allocations` list.
3. Return `INFEASIBLE` only when exhaustive search or the solver proves that no
   complete allocation exists. A timeout is never proof.
4. `504 Gateway Timeout` is reserved for infrastructure/network timeouts, not for
   a solver reaching its configured time limit.

Input validation errors use HTTP `400` with `VALIDATION_ERROR` and field-level
details. A mathematically infeasible but structurally valid dataset uses HTTP
`422` with `INFEASIBLE`; the two must never be conflated.

`termination_reason` is a string and must be consistent with `status`. Values
emitted by the implementation:

| `termination_reason` | Emitted with status | Meaning |
| :--- | :--- | :--- |
| `OPTIMALITY_PROVEN` | `OPTIMAL` | MILP proved the optimum. |
| `TIME_LIMIT` | `FEASIBLE` or `NO_SOLUTION_FOUND` | Solver reached the time limit; status reflects whether a complete incumbent exists. |
| `INFEASIBILITY_PROVEN` | `INFEASIBLE` | MILP proved no complete Policy A allocation exists. |
| `NO_ELIGIBLE_WAREHOUSE` | `INFEASIBLE` | At least one order has no eligible warehouse (missing route, zero capacity, or insufficient stock). |
| `HEURISTIC_COMPLETE` | `FEASIBLE` | Baseline assigned every order (not a proof of optimality). |
| `BASELINE_FAILED` | `NO_SOLUTION_FOUND` | Greedy baseline could not place an order. |
| `VALIDATION_ERROR` | `ERROR` | Request/dataset failed validation (mapped to HTTP 400). |
| `EXECUTION_ERROR` | `ERROR` | Unexpected execution failure (mapped to HTTP 500). |
| `SOLVER_ERROR` | `ERROR` | Solver returned a non-solution status such as unbounded or other failure. |
| `INVALID_SOLUTION` | `ERROR` | Solver returned a missing, fractional, or duplicate assignment. |

`parameters.seed` is accepted for contract compatibility; both algorithms are
deterministic and currently do not use random numbers.

---

## 6. TV1–TV6 integration mapping

| Component | Data source | Policy A rules to follow |
| :--- | :--- | :--- |
| **TV1** | `docs/mathematical-model.md` | Full fulfillment, exactly one warehouse per order, no split, no unassigned variable, shipping-cost-only objective. |
| **TV2** | `data/schema/dataset.schema.json`, `docs/data-dictionary.md` | Canonical field names, complete per-SKU inventory, order-count capacity, finite non-negative shipping costs, route omission means unavailable. |
| **TV3** | Canonical dataset (`dataset` payload) | Return one warehouse per order; enforce per-SKU stock and `capacity_orders`; report `OPTIMAL`/`FEASIBLE`/`INFEASIBLE`/`NO_SOLUTION_FOUND`/`ERROR` accurately. |
| **TV4** | API responses in §4 | Display exactly one warehouse per order, order-count utilization, and shipping cost only; no split or penalty views. |
| **TV5** | API request/response and canonical schema | Validate every inline/stored dataset against the canonical schema before solving; preserve the status and error distinctions in §5. |
| **TV6** | API contract and testing strategy | Verify one-warehouse-per-order, per-SKU stock, order-count capacity, cost recomputation, status semantics, and infeasibility-vs-timeout behavior. |

### 6.1 Field/unit consistency checklist

| Item | Canonical value |
| :--- | :--- |
| Warehouse ID field | `warehouse_id` (not `id`) |
| Capacity field/unit | `capacity_orders`, measured in orders |
| Inventory field | `inventory` map on each warehouse, complete for every SKU |
| Order ID field | `order_id` |
| Demand field | `items` map, positive integer quantities |
| Cost field | `shipping_costs` map, finite non-negative cost per available warehouse |
| Unavailable route | Warehouse key omitted from `shipping_costs` |
| Inventory stock | Integer `>= 0`; zero means unavailable |
| Objective | Total shipping cost only |
| Allocation response | One `warehouse_id` per `order_id` |

Any implementation that uses different names, item-unit capacity, penalty
fields, split allocations, or a different status vocabulary is non-conforming
and must be updated by its owning role (TV3/TV4/TV5).
