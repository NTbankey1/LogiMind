# Existing Data Audit — LogiMind

Audit date: 2026-12-22  
Scope: datasets present before the real-world data acquisition task: `data/samples/`,
`data/legacy/`, `data/schema/`, generator/validator, feasibility checker, solver,
backend, frontend, and benchmark/test infrastructure.

## 1. System components inspected

- `data/schema/dataset.schema.json`: canonical Policy A JSON Schema Draft 2020-12.
  Required top-level fields: `schema_version` (`"1.0"`), `dataset_id`, `name`,
  `description`, `policy` (`"A"`), `skus`, `warehouses`, `orders`; optional
  `metadata` with `additionalProperties: false`.
- `scripts/validate_dataset.py`: JSON Schema plus cross-record semantic checks
  (unique IDs, complete inventory mappings, valid SKU/warehouse references,
  positive integer quantities, finite non-negative costs, boolean rejection,
  Policy B field rejection).
- `scripts/generate_dataset.py`: deterministic feasible-by-construction generator
  using a known complete assignment plus random buffers; records `generator` and
  `seed` in metadata.
- `scripts/check_feasibility.py`: exhaustive small-instance oracle returning
  `FEASIBLE`, `INFEASIBLE`, `UNKNOWN`, or `INVALID` (does not prove optimality).
- `src/logimind/algorithms/`: deterministic greedy Baseline, SciPy/HiGHS MILP,
  independent `result.verify()` checks complete allocation, one warehouse per
  order, capacity, inventory, route availability, and total cost.
- `src/logimind/backend/`: FastAPI envelopes, inline dataset run/compare (which
  persists the dataset), SQLite persistence/history, validation and resource
  limits.
- `src/frontend/`: React + Vite + TypeScript UI consuming the real API, with
  Vitest component tests and Playwright browser E2E.
- `tests/`, `reports/optimization/`: 152 Python tests, 15 Vitest tests, 10
  Playwright E2E tests before this task (13 after adding real-world E2E), and
  synthetic benchmark scripts (10 fixtures + 300-order generated benchmark).

## 2. Dataset inventory (pre-existing)

All ten fixtures under `data/samples/` were executed through
`python scripts/validate_dataset.py data/samples/`: **10 datasets validated, 0
validation errors**. The legacy fixture is intentionally outside the Policy A
contract and fails schema validation.

| Dataset ID | Source | Synthetic or real | Orders | Warehouses | SKUs | Inventory | Capacity | Shipping costs | Validation result | Limitations |
| :--- | :--- | :--- | ---: | ---: | ---: | :--- | :--- | :--- | :--- | :--- |
| `sample-small` (`sample_small.json`) | Hand-authored TV2 manual fixture (`metadata.generator = "LogiMind TV2 manual baseline fixture"`, seed 20261111) | Synthetic | 3 | 2 | 2 | Hand-authored integer stock per warehouse/SKU (15 units per warehouse) | Hand-authored `capacity_orders` (2 and 2) | Hand-authored small cost matrix with 2 routes/order | PASS (schema + business rules); oracle FEASIBLE | Toy scale; no observed demand/cost; costs arbitrary; capacity in orders only |
| `sample-medium` (`sample_medium.json`) | TV2 generator (`LogiMind TV2 dataset generator`, seed 20261111) | Synthetic | 20 | 4 | 5 | Generated from known assignment plus random buffer | Generated assigned count plus buffer (5, 7, 6, 6) | Generated uniform-ish random costs, ~85% routes | PASS; oracle not attempted (large); benchmark MILP/Baseline complete | Random cost/stock/capacity; no real SKU semantics or locations |
| `sample-large` (`sample_large.json`) | TV2 generator (seed 20261112) | Synthetic | 60 | 8 | 10 | Generated from known assignment plus buffer | Generated assigned count plus buffer | Generated random costs, ~85% routes | PASS; feasible by construction; MILP benchmark OPTIMAL, Baseline fails | Modest scale; synthetic demand; not operationally realistic |
| `sample-infeasible` (`sample_infeasible.json`) | TV2 controlled fixture (`LogiMind TV2 controlled infeasibility fixture`, seed 20261111) | Synthetic | 3 | 2 | 1 | Hand-authored (100 units each) | Total capacity 2 < 3 orders | Hand-authored equal costs | PASS structural; oracle INFEASIBLE | Deliberately infeasible; tests status only |
| `edge-tight-capacity` (`edge_tight_capacity.json`) | TV2 edge-case fixture (seed 20261111) | Synthetic | 3 | 2 | 1 | Hand-authored (20 units each) | Total capacity equals order count exactly | Hand-authored costs | PASS; oracle FEASIBLE | Single SKU; only capacity tightness edge |
| `edge-tight-inventory` (`edge_tight_inventory.json`) | TV2 edge-case fixture (seed 20261111) | Synthetic | 2 | 2 | 2 | Hand-authored; SKU-A demand equals total stock | Hand-authored capacity 2 per warehouse | Hand-authored costs | PASS; oracle FEASIBLE | Two orders only; no real demand |
| `edge-equal-costs` (`edge_equal_costs.json`) | TV2 edge-case fixture (seed 20261111) | Synthetic | 2 | 2 | 1 | Hand-authored (10 units each) | Hand-authored capacity 2 each | Equal costs for tie-breaking | PASS; oracle FEASIBLE | Single SKU; tie-break edge only |
| `edge-zero-stock` (`edge_zero_stock.json`) | TV2 edge-case fixture (seed 20261111) | Synthetic | 2 | 2 | 2 | One warehouse has explicit 0 stock for a SKU | Hand-authored capacity 2 each | Hand-authored costs | PASS; oracle FEASIBLE | Tiny two-SKU edge case |
| `edge-unavailable-route` (`edge_unavailable_route.json`) | TV2 edge-case fixture (seed 20261111) | Synthetic | 2 | 2 | 1 | Hand-authored (10 units each) | Hand-authored capacity 2 each | One route deliberately omitted | PASS; oracle FEASIBLE | Tiny edge case; not freight-derived |
| `edge-infeasible-stock` (`edge_infeasible_stock.json`) | TV2 edge-case fixture (seed 20261111) | Synthetic | 1 | 2 | 1 | Hand-authored (10 units each; order asks 50) | Hand-authored capacity 2 each | Hand-authored costs | PASS structural; oracle INFEASIBLE | Deliberately infeasible; one order only |
| `benchmark_data` (`data/legacy/benchmark_data.json`) | Legacy prototype fixture (nearest-warehouse demonstration in `scripts/validate_orders.py`) | Synthetic / demo | 2 | 3 | 3 SKUs referenced (`LAPTOP_ASUS`, `MOUSE_LOGITECH`, `SMARTPHONE_IPHONE`) | Not present; has `capacity`, `current_occupancy`, `location` only | Warehouse aggregate capacity (1000/500/800) with occupancy | Not present; uses Euclidean distance from coordinates | **FAIL** canonical schema: missing Policy A fields; list items and destination/location fields; not Policy A | Not Policy A: no per-SKU inventory, no precomputed cost matrix, no order-count capacity, no requirement for full assignment |

Not a dataset: `data/logimind_backend.sqlite3` is local runtime SQLite state seeded
from `data/samples/`, git-ignored, and contains no new observed dataset.

## 3. Structural validity vs real-world validity

### Structurally valid
- All 10 `data/samples/*.json` files pass schema and semantic validation.
- The legacy file is deliberately non-canonical and must not enter the API/engine.

### Semantically valid within the model
- The 10 Policy A fixtures obey unique IDs, complete inventory maps, route
  semantics (omitted = unavailable), capacity counted in orders, and per-SKU stock.
- Feasibility expectations were verified: 8 FEASIBLE and 2 INFEASIBLE by the
  exhaustive oracle for fixtures in its range; `sample_large` is feasible by
  construction.

### Operationally realistic
- **No.** Every pre-existing fixture is synthetic or hand-authored. Inventory,
  capacities, demand quantities, and costs come from generator seeds, buffers, or
  arbitrary hand values. No file records observed warehouse inventory snapshots,
  observed capacity limits, observed freight rates, customer destinations, or
  delivery deadlines.
- `data/samples/` has no provenance fields beyond generator/seed; no license,
  source URL, observed/derived/simulated classification, currency, or assumptions.

### Suitable for optimization experiments
- **Yes, for solver correctness and controlled edge cases.** They cover Policy A
  invariants, infeasibility, ties, unavailable routes, tight resources, and
  scale up to 60 orders / 8 warehouses / 10 SKUs.
- **Insufficient for real-world validation.** They cannot establish that Policy A
  matches commercial fulfilment operations or that freight/capacity parameters
  reflect reality.

## 4. Schema and pipeline gaps identified before this task

1. `metadata` accepted only `generator` and `seed`; provenance, license,
   synthetic/derived flags, assumptions, limitations, currency, and field-level
   provenance could not be stored in canonical datasets without changing schema.
2. No real-world acquisition/transformation pipeline existed under
   `src/logimind/data/`.
3. The generator's shipping costs are random synthetic values, not observed or
   derived freight.
4. The legacy prototype uses distance and aggregate capacity; it is intentionally
   separate and not an implementation of Policy A.
5. No dataset in the repository observed warehouse inventory or capacity; any future
   real-world scenario must label missing fields as unknown/assumed/simulated.
