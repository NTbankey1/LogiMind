# Olist Deep Acquisition & Validation Report

Date: 2026-12-22  
Branch: `feat/real-world-data-validation` (no commit, push, or merge performed)

## 1. What was acquired

**Brazilian E-Commerce Public Dataset by Olist** (Kaggle:
https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), license
**CC BY-NC-SA 4.0** (Attribution-NonCommercial-ShareAlike 4.0 International).

Direct Kaggle download was not available in this session (logged-out Kaggle
session; official archive exceeded Browser MCP's 25 MiB download cap; no auth
bypass attempted). On 2026-12-22 the six original CSV tables needed for
allocation validation were acquired from the public Hugging Face mirror
`aviahYadler/Olist_Ecommerce_Dataset` (no authentication):

| File | Rows | Size (bytes) | SHA-256 (mirror copy) |
| :--- | ---: | ---: | :--- |
| `olist_orders_dataset.csv` | 99,441 | 17,654,914 | `8df58ef3d2d7e9944010f7beecd9b75367f5588ec6e3c91cec19ae3345ef9ecf` |
| `olist_order_items_dataset.csv` | 112,650 | 15,438,671 | `0bc4d068c4fe38cbb01bd90e8746e3c613fe7b4baef75fab7b0e329701c3e279` |
| `olist_products_dataset.csv` | 32,951 | 2,379,446 | `3e6569628a17fbc75fd206ee357b59e20364b9afa90f5b6cd5b4d624c58aa9cc` |
| `olist_sellers_dataset.csv` | 3,095 | 174,703 | `1f643d2b950373b85735e7794b20986f528d7a000432e7c6f9bcbb44d0846a0e` |
| `olist_customers_dataset.csv` | 99,441 | 9,033,957 | `983a422239e1712ded753b3bf9ecf47dc73f144d306029dcfa99e70a226883d2` |
| `product_category_name_translation.csv` | 71 | 2,613 | `a81f0d1f27b27e7293f761bc79e3ce8f348ee39c4b3ed3e49bde38f478586278` |

Raw files are stored locally under `data/raw/olist_brazilian_ecommerce/`
(git-ignored) and hash-verified by the pipeline before transformation. Row counts
match the documented original Olist tables (orders 99,441; items 112,650;
products 32,951; sellers 3,095; customers 99,441; category translations 71).
Independent hash comparison against Kaggle itself was not possible without
authenticated access; this limitation is explicitly recorded in
`OLIST_RAW_DATA_MANIFEST.md`. Attribution/license metadata is attached to every
canonical Olist dataset, and the derived files inherit CC BY-NC-SA 4.0.

## 2. Data quality and observed content

Full generated quality report: `OLIST_DATA_QUALITY_REPORT.md`.
- Raw purchase period: 2016-09-04 21:15:19 to 2018-10-17 17:30:18.
- Order status counts: delivered 96,478; shipped 1,107; canceled 625;
  unavailable 609; invoiced 314; processing 301; created 5; approved 2.
- Orders with valid items: 98,666; single-seller 97,388; **multi-seller 1,278
  (1.2953%)**.
- Item validation rejections: 0 (all 112,650 item rows have known order, seller,
  product, positive price, and finite non-negative freight).
- Missing values: orders — `order_approved_at` 160, `order_delivered_carrier_date`
  1,783, `order_delivered_customer_date` 2,965; products — category fields and
  dimensions/weight: category-related columns 610 each, weight/dimensions 2 each;
  other four tables have no missing values.
- Selected deterministic subset: delivered single-seller orders purchased in
  2017, ≤3 item rows and ≤3 distinct products from four sellers in four states
  (SP/RJ/MG/RS), products restricted to top 100 candidate-order SKUs, first 30
  orders per seller sorted by timestamp/order_id.
  - **120 orders / 32 SKUs / 4 sellers / 126 item rows / 126 units**
  - Selected period: 2017-01-17 16:59:30 to 2017-06-12 17:53:24
  - Observed freight (BRL): total **2936.19**, min **9.69**, median **21.11**,
    max **89.46**
  - Observed merchandise value: **15,724.46 BRL**
  - Observed product weight total: **309,345 g** (mean order weight 2,577.88 g;
    0 selected orders missing weight)
  - Seller states: 30 orders each from MG, RJ, RS, SP; customer states include
    RJ 30, SP 30, MG 12, SC 9, MA 6, PR 5, RS 5, BA 4, PA 4, GO 3, etc.
  - Observed delivery time: mean actual **12.22 days**, mean estimated
    **27.87 days**, **2 delivered-late orders** in the selected subset.
  - Derived freight model: **335 state pairs** from **42,950** observed
    single-seller delivered-2017 orders in the full raw data.

## 3. Observed, derived, simulated, assumed

| Category | Olist fields |
| :--- | :--- |
| **Observed** | order_id, product_id/product category, seller_id/seller state, order-item price and `freight_value`, product weight/dimensions, purchase/delivery timestamps, coarse customer state |
| **Derived** | order–SKU quantity = count of Olist `order_item` rows (Olist has no explicit quantity column); whole-order freight = sum of item `freight_value` for single-seller orders; Scenario A minimal per-seller inventory/capacity; Scenario B alternative-seller route costs (state-pair mean observed freight × observed order-weight factor, clamped 0.5–2.0), round-robin stock/capacity; Scenario D costs/capacity |
| **Simulated** | Scenario C hidden assignment, inventory, capacity, route availability (10% omission except hidden route), shipping cost (seed 20261223) |
| **Assumed** | seller_id is a fulfillment-node proxy, not an Olist warehouse; no counterfactual route is treated as observed; multi-seller orders are excluded under Policy A |

No `customer_id`, `customer_unique_id`, customer zip prefix, customer city, or
customer-level rows are exported in canonical Olist datasets. Only coarse
customer state is retained in the intermediate observed subset and used to derive
alternative route costs.

## 4. Canonical Olist datasets (`data/real_world/olist/`)

| Dataset ID | Scenario | Observed vs derived/simulated |
| :--- | :--- | :--- |
| `real_olist_observed` | A. Observed single-seller actual routes/freight | Actual seller route and summed observed freight per order; minimal derived seller stock/capacity; single available route per order |
| `real_olist_derived` | B. Derived multi-seller network | Actual seller route observed; alternative seller routes derived from observed state-pair freight + weight factor; round-robin derived stock/capacity |
| `real_olist_simulated` | C. Seeded operational simulation | Observed orders/SKUs/price/weight; all seller inventory/capacity/routes/costs simulated with seed 20261223 |
| `real_olist_infeasible` | D. Controlled infeasible | 12 observed orders, 2 seller nodes, total capacity n−1, total-demand inventory, derived costs |

All 4 files pass `python scripts/validate_dataset.py data/real_world/olist/`:
**4 datasets validated, 0 validation errors**. Observed and infeasible oracle
results: observed FEASIBLE; infeasible INFEASIBLE.

## 5. Experiment results (executed, 3 repeats, 30 s limit)

Full table: `OLIST_EXPERIMENT_RESULTS.md` and `olist_experiment_results.json`.

| Scenario | Algorithm | Status | Cost (BRL) | Assigned / total | Median runtime (s) | Capacity util mean/max (%) | Inventory util (%) | Independent verification |
| :--- | :--- | :--- | ---: | ---: | ---: | :--- | ---: | :--- |
| A Observed | BASELINE | FEASIBLE | 2936.19 | 120/120 | 0.000553 | 100/100 | 100.00 | PASSED (120 orders, cost 2936.19) |
| A Observed | MILP | OPTIMAL | 2936.19 | 120/120 | 0.058026 | 100/100 | 100.00 | PASSED (120 orders, cost 2936.19) |
| B Derived | BASELINE | NO_SOLUTION_FOUND | — | 0/120 | 0.000818 | — | — | not applicable |
| B Derived | MILP | OPTIMAL | 2371.20 | 120/120 | 0.157149 | 90.91/100 | 65.62 | PASSED (120 orders, cost 2371.20) |
| C Simulated | BASELINE | NO_SOLUTION_FOUND | — | 0/120 | 0.000927 | — | — | not applicable |
| C Simulated | MILP | OPTIMAL | 660.81 | 120/120 | 0.160617 | 93.04/100 | 45.49 | PASSED (120 orders, cost 660.81) |
| D Infeasible | BASELINE | NO_SOLUTION_FOUND | — | 0/12 | 0.000076 | — | — | not applicable |
| D Infeasible | MILP | INFEASIBLE | — | 0/12 | 0.004757 | — | — | not applicable |

Comparison rules:
- Scenario A: both complete, cost equal (0.00 absolute, 0.0000% relative),
  because only the actual seller route is observed.
- Scenarios B/C/D: relative savings **not calculated** because Baseline did not
  produce a complete feasible allocation. Scenario B's 2371.20 BRL MILP cost uses
  observed actual-seller freight plus derived alternative-seller proxies and is
  **not** evidence of real marketplace savings.

## 6. Model realism findings from Olist

- **Seller ≠ warehouse**: Olist sellers are marketplace merchants; Olist's own
  logistics partners are not identified. Treating seller_id as a fulfillment node
  is an explicit assumption, not observed warehouse data.
- **Multi-seller orders**: 1,278 raw orders (1.3%) contain items from multiple
  sellers. Policy A forbids split shipment, so these are excluded; they cannot be
  represented under Policy A without a business-rule change.
- **Freight values**: Olist `freight_value` is observed per order item in BRL. For
  single-seller orders it sums naturally into a whole-order actual-seller freight
  cost; it does not provide counterfactual costs for shipping the same order from
  a different seller/warehouse.
- **Inventory/capacity**: still absent. Product weight/dimensions are observed
  (2 missing product rows in raw data), and delivery timestamps exist (mean actual
  12.22 vs estimated 27.87 days; 2 late in selected subset), which supports
  future weight/volume capacity and SLA models — but current Policy A only counts
  orders and has no deadlines.
- **Licensing**: CC BY-NC-SA 4.0 (non-commercial, share-alike). Derived canonical
  Olist datasets inherit this license and should not be mixed into commercial
  deployment without legal review.

## 7. Tests executed (after Olist additions)

> **UI integration update (2026-12-22):** after integrating the new React 19 +
> Tailwind interface and adding simulation/benchmark API tests, the combined
> suite is **182 Python tests passed** (coverage 83.74%), **13 Vitest tests
> passed** (85.3% statements) and **11 Playwright E2E tests passed** (including
> the Olist derived/BRL and infeasible scenarios). The row below is the
> historical Olist-only snapshot.

| Check | Command | Result |
| :--- | :--- | :--- |
| Python tests + coverage | `.venv/bin/python -m pytest -q --cov=logimind --cov=scripts --cov-fail-under=75` | **180 passed**, coverage **83.56%** (gate 75%; 1 third-party Starlette warning) |
| Ruff lint | `.venv/bin/python -m ruff check src scripts tests` | **All checks passed** |
| Samples validation | `.venv/bin/python scripts/validate_dataset.py data/samples/` | 10 validated, 0 errors |
| Online Retail validation | `.venv/bin/python scripts/validate_dataset.py data/real_world/` | 4 validated, 0 errors |
| Olist validation | `.venv/bin/python scripts/validate_dataset.py data/real_world/olist/` | 4 validated, 0 errors |
| Frontend E2E | `npm --prefix src/frontend run test:e2e` | **14 passed** (includes Olist derived UI compare test) |
| Markdown/JSON check | link scan + JSON parse | all valid after report links added |

Added tests: `tests/real_world/test_olist_pipeline.py` (6 tests: committed
provenance/validation, observed single-route positive freight, solver/oracle
invariants, experiment artifacts, synthetic CSV pipeline+experiment execution,
raw hash mismatch and deterministic selection) and one Olist API persistence test
in `tests/real_world/test_real_world_api.py`.

## 8. Reproduction commands

```bash
# Olist raw files are local under data/raw/olist_brazilian_ecommerce/ (git-ignored)
python -m logimind.data.real_world.olist_pipeline
python scripts/validate_dataset.py data/real_world/olist/
python -m logimind.data.real_world.olist_experiment

# Full verification
python -m pytest -q --cov=logimind --cov=scripts --cov-fail-under=75
python -m ruff check src scripts tests
npm --prefix src/frontend run test:e2e
```

## 9. Files added for Olist

- `src/logimind/data/real_world/olist.py` (acquisition verification, cleaning,
  selection, freight derivation, 4 scenario builders)
- `src/logimind/data/real_world/olist_pipeline.py` (CLI transform/validate/report)
- `src/logimind/data/real_world/olist_experiment.py` (Baseline vs MILP experiments)
- `tests/real_world/test_olist_pipeline.py`
- `src/frontend/e2e/real-world.spec.js` (added one Olist browser scenario)
- `data/real_world/olist/{real_olist_observed,real_olist_derived,real_olist_simulated,real_olist_infeasible}.json`
- `data/real_world/olist/README.md`
- `reports/real-world-data/OLIST_RAW_DATA_MANIFEST.md` and `.json`
- `reports/real-world-data/OLIST_DATA_QUALITY_REPORT.md`
- `reports/real-world-data/OLIST_EXPERIMENT_RESULTS.md` and `olist_experiment_results.json`
- `reports/real-world-data/olist_observed_subset.json`
- `reports/real-world-data/olist_transformation_stats.json`
- `reports/real-world-data/OLIST_FINAL_REPORT.md` (this file)
- Updated `data/real_world/README.md`, `data/README.md`,
  `reports/real-world-data/DATASET_RESEARCH.md`,
  `reports/real-world-data/FINAL_REPORT.md`
