# Final Report — Real-World Data Acquisition, Data Engineering & LogiMind Validation

Date: 2026-12-22  
Branch: `feat/real-world-data-validation` (no commit, push, or merge performed)

> **Second-stage addendum (2026-12-22):** After the UCI Online Retail validation,
> Olist was acquired via a public Hugging Face mirror of the Kaggle files
> (CC BY-NC-SA 4.0, hash-verified locally; six CSVs, row counts matching the
> documented Olist tables). See [OLIST_FINAL_REPORT.md](OLIST_FINAL_REPORT.md),
> [OLIST_DATA_QUALITY_REPORT.md](OLIST_DATA_QUALITY_REPORT.md),
> [OLIST_EXPERIMENT_RESULTS.md](OLIST_EXPERIMENT_RESULTS.md), and
> `data/real_world/olist/` for the deeper acquisition, scenarios, and tests.
> Current combined verification after UI integration (2026-12-22): **182 Python
> tests passed** (coverage **83.74%**, gate 75%), **13 Vitest tests passed**,
> **11 Playwright browser E2E tests passed**, `ruff check src scripts tests`
> clean, and 18 canonical datasets validated (10 samples + 4 UCI-derived + 4
> Olist-derived). The historical pre-UI snapshots below recorded 180 Python /
> 15 Vitest / 14 Playwright at their respective points in time.

## 1. Answers to the required questions

### 1. What real-world dataset was acquired?
**UCI Online Retail** (Online Retail, donated 2015 by Daqing Chen), downloaded
from the official UCI Machine Learning Repository as `online+retail.zip`
(23.2 MB approx., SHA-256 `f5385cbb54bbebf7196389109c6b0621faab0c304e3702548165e71c84aede8b`)
containing `Online Retail.xlsx` (SHA-256
`43465a06f2ccf7c8b5bd2892bc7defb52f97487934fe93b16ae4c3936424676d`).
Raw files remain locally under `data/raw/uci_online_retail/` (git-ignored).

### 2. Who published it?
Daqing Chen (University of East London / London South Bank University) via the
UCI Machine Learning Repository. Citation: Chen, D. (2015). *Online Retail*
[Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C5BW33.

### 3. What license governs it?
**Creative Commons Attribution 4.0 International (CC BY 4.0)**, verified on the
official UCI dataset page. Attribution and license are stored in the raw manifest,
every canonical dataset's metadata, and `data/real_world/README.md`.

### 4. Why was it selected?
- Official direct download without authentication; clear CC BY 4.0 license.
- Real observed invoice/order IDs, StockCodes, descriptions, quantities,
  timestamps, unit prices, and country information.
- Manageable enough for deterministic local processing and tests with only the
  Python standard library for XLSX reading (no heavy dependency).
- Olist was inspected but not acquired in this run: Kaggle page is logged-out in
  this browser, archive exceeded the Browser MCP 25 MiB download cap, and its
  license is CC BY-NC-SA 4.0. Olist also lacks warehouses/inventory/capacity and
  has multi-seller order semantics incompatible with assuming sellers = warehouses.
- M5 Forecasting was inspected and rejected as a fulfillment dataset: it is a
  store–item sales forecasting competition with no orders, warehouses, inventory
  snapshots, capacity, or shipping costs.

### 5. What information does it contain?
541,909 raw rows and 8 columns: `InvoiceNo`, `StockCode`, `Description`,
`Quantity`, `InvoiceDate` (Excel serial seconds converted to datetime), `UnitPrice`
(GBP), `CustomerID`, `Country`. Observed raw period: 2010-12-01 08:26 to
2011-12-09 12:50. It includes product sales, cancellations (`C` invoices),
negative/zero quantities, zero/negative prices, non-product stock codes, missing
CustomerID/Description, and customer countries (mostly United Kingdom).

### 6. What information is missing?
There are **no** warehouse/seller facility IDs, facility locations, dispatch
origin coordinates, inventory snapshots, warehouse order capacity, freight or
shipping cost values, package weight/dimensions, promised delivery deadlines,
service levels, returns status, or per-facility fulfillment assignment.
Therefore none of those fields can be claimed as observed.

### 7. Which fields are observed, derived, or simulated?
- **Observed:** normalized invoice/order IDs, observed product StockCodes and
  descriptions, observed positive integer quantities, observed unit prices (used
  only for intermediate merchandise-value/cost derivations), observed timestamps.
- **Derived (Scenario A):** per-SKU aggregate stock equal to observed demand and
  order capacity equal to observed order count (minimal structural completion).
- **Assumed (Scenario A):** one structural UK dispatch origin `ORIGIN-UK` and
  `0.0` shipping-cost placeholder route; neither is observed.
- **Derived (Scenario B):** four virtual warehouses, round-robin stock/capacity
  with 10% ceiling buffers, deterministic shipping-cost proxy formula based on
  observed merchandise value, quantity, and order-ID character ordinal noise.
- **Simulated (Scenario C):** seeded (`20261222`) warehouse assignment,
  inventory, capacity, route availability (10% omission except hidden feasible
  route), and shipping-cost formula using fixed-seed uniform noise.
- **Simulated/controlled (Scenario D):** capacity shortage total `n - 1` across
  two virtual warehouses, total-demand inventory, derived shipping costs.
- Every canonical file carries `metadata.field_provenance` with `observed`,
  `derived`, `simulated`, and `assumed` arrays. `CustomerID` is excluded from all
  outputs.

### 8. How was it transformed into LogiMind format?
Implemented in `src/logimind/data/real_world/`:
- `xlsx_reader.py`: streaming standard-library XLSX parser.
- `transformer.py`: line cleaning, missing-value handling, ID/quantity
  normalization, PII removal (no CustomerID), duplicate order–SKU aggregation,
  deterministic November 2011 subset selection.
- `scenarios.py`: four canonical scenario builders with provenance metadata and
  explicit formulas.
- `pipeline.py`: raw hash verification, schema/business validation, necessary
  conditions, feasibility oracle where tractable, manifest and quality report
  generation.
- `experiment.py`: repeated Baseline/MILP experiments, independent verification,
  sensitivity experiments, Markdown/JSON results.

Detailed stages and formulas: `TRANSFORMATION_SPEC.md`. Subset rule: November
2011 invoices with 1–3 SKUs and total quantity ≤ 50, top 100 SKUs by invoice
count, first 200 eligible orders; selected **112 orders, 85 SKUs, 157 order–SKU
lines, 2,005 units**, observed period 2011-11-01T15:48:00 to
2011-11-30T14:21:00, observed merchandise value £6,875.16.

### 9. Did the canonical dataset pass validation?
**Yes.** All 4 committed canonical datasets under `data/real_world/` pass
`python scripts/validate_dataset.py data/real_world/`:
- `real_online_retail_observed.json` — PASS
- `real_online_retail_derived.json` — PASS
- `real_online_retail_simulated.json` — PASS
- `real_online_retail_infeasible.json` — PASS
Result: `4 datasets validated. 0 validation errors.` Existing 10 samples also
remain valid (`10 datasets validated, 0 errors`), and provenance metadata was
added as backward-compatible optional fields in schema version `1.0`.

### 10. Did Baseline run successfully?
On the real-derived scenarios:
- Observed (Scenario A, single origin): `FEASIBLE`, 112/112 orders, cost 0.00
  (placeholder route), median runtime ~0.000232 s.
- Derived (Scenario B): `NO_SOLUTION_FOUND`, `BASELINE_FAILED`, 0/112 complete
  orders, cost `null`, median runtime ~0.000197 s.
- Simulated (Scenario C): `NO_SOLUTION_FOUND`, `BASELINE_FAILED`, 0/112, cost
  `null`, median runtime ~0.000172 s.
- Infeasible (Scenario D): `NO_SOLUTION_FOUND`, `BASELINE_FAILED`, 0/12, cost
  `null`, median runtime ~0.000045 s.

### 11. Did MILP run successfully?
**Yes** on every scenario:
- Observed: `OPTIMAL`, 112/112, cost 0.00 (placeholder), median ~0.031958 s.
- Derived: `OPTIMAL`, 112/112, cost **1602.75 GBP**, gap 0.0, median ~0.056457 s.
- Simulated: `OPTIMAL`, 112/112, cost **1500.55 GBP**, gap 0.0, median ~0.055267 s.
- Infeasible: `INFEASIBLE`, `INFEASIBILITY_PROVEN`, 0/12, cost `null`, median
  ~0.004449 s.

### 12. Did independent verification pass?
**Yes** for every complete solution: explicit `logimind.algorithms.result.verify`
re-ran on all `OPTIMAL`/`FEASIBLE` allocations and matched summary cost. Example
verified strings: observed `PASSED (112 orders, cost 0.00)`, derived
`PASSED (112 orders, cost 1602.75)`, simulated `PASSED (112 orders, cost
1500.55)`. MILP solutions allocate all orders exactly once, satisfying inventory,
capacity, and available-route constraints.

### 13. What are the actual benchmark results?
Full tables: `EXPERIMENT_RESULTS.md` and `experiment_results.json`.

Main results (3 repeats, 30 s limit, median internal solver time):

| Scenario | Algorithm | Status | Cost (GBP) | Assigned | Unassigned | Capacity util mean/max (%) | Inventory util (%) |
| :--- | :--- | :--- | ---: | ---: | ---: | :--- | ---: |
| A Observed | Baseline | FEASIBLE | 0.00 | 112/112 | 0 | 100/100 | 100 |
| A Observed | MILP | OPTIMAL | 0.00 | 112/112 | 0 | 100/100 | 100 |
| B Derived | Baseline | NO_SOLUTION_FOUND | — | 0/112 | 112 | — | — |
| B Derived | MILP | OPTIMAL | 1602.75 | 112/112 | 0 | 90.32/93.55 | 88.33 |
| C Simulated | Baseline | NO_SOLUTION_FOUND | — | 0/112 | 112 | — | — |
| C Simulated | MILP | OPTIMAL | 1500.55 | 112/112 | 0 | 93.37/100.00 | 85.07 |
| D Infeasible | Baseline | NO_SOLUTION_FOUND | — | 0/12 | 12 | — | — |
| D Infeasible | MILP | INFEASIBLE | — | 0/12 | 12 | — | — |

Cost improvement is **not calculated** for B/C/D because Baseline did not produce
a complete feasible allocation. Scenario A both complete but cost 0.00, so
relative savings is undefined.

Sensitivity highlights:
- **Dataset size (derived):** MILP stays OPTIMAL; median runtime rises from
  ~0.0054 s (20 orders) to ~0.0571 s (112 orders); Baseline fails from 50 orders
  onward (complete at 20 orders with equal cost 226.22).
- **Resource buffers (derived, 112 orders):** MILP stays OPTIMAL across 0–100%
  buffers with cost decreasing from 1615.24 to 1571.61 GBP; Baseline remains
  `NO_SOLUTION_FOUND` on this tight-stock construction.
- **Shipping-cost assumption:** MILP cost 1350.07 / 1602.75 / 2023.97 GBP for
  cost-rate 0.02 / 0.05 / 0.10; Baseline still fails, so no relative savings.
- **SKU diversity / top-K coverage:** 5→85 SKUs yields 16→112 eligible orders;
  MILP OPTIMAL on all, runtime ~0.0076→~0.0563 s.
- **Abundant-stock/capacity controlled derived variant:** when both complete,
  MILP improves Baseline by **1.3506%** (1469.71→1449.86 GBP absolute 19.85) at
  capacity 32/warehouse, **0.7381%** (1450.95→1440.24, absolute 10.71) at
  capacity 40/warehouse, and **0.0000%** (1435.62) at capacity 112/warehouse.
  This is a derived proxy experiment, not observed freight or real-world savings.

### 14. What does the experiment prove?
- The real-world transformation pipeline produces valid Policy A datasets from a
  real observed e-commerce transaction log with explicit provenance.
- LogiMind's API/SQLite/UI can ingest and run these datasets end-to-end.
- MILP solves the transformed scenarios optimally under Policy A and passes
  independent verification; on tight derived/simulated resources, greedy Baseline
  can fail to complete all orders while MILP finds a complete optimum.
- Controlled infeasibility is correctly proven by MILP (`INFEASIBLE`), while
  Baseline reports `NO_SOLUTION_FOUND`.
- Under a controlled derived capacity-contention variant where Baseline completes,
  MILP yields a measured cost reduction (up to ~1.35% on that proxy configuration).
- Schema extension for provenance is backward compatible; existing fixtures/tests
  remain intact.

### 15. What does it NOT prove?
- It does **not** prove real-world multi-warehouse cost savings: UCI Online Retail
  has no warehouses, inventory snapshots, warehouse capacity, or freight costs.
  All multi-warehouse facility/stock/capacity/cost fields in Scenarios B–D are
  derived or simulated.
- It does not validate seller-as-warehouse assumptions (not supported by UCI or
  Olist semantics), real freight rate comparability, weight/volume capacity,
  delivery deadlines, service levels, replenishment, or returns logistics.
- It does not prove production scalability beyond 112 orders × 4 virtual
  warehouses on this machine (the separate synthetic large benchmark covers 300
  orders × 12 warehouses, not real data).
- It does not claim Olist or M5 validation; they were researched only, not
  acquired.

### 16. What changes are needed before real business deployment?
See `MODEL_REALISM_ASSESSMENT.md`: reliable facility/warehouse master data with
locations; inventory snapshots with reservations/safety stock/replenishment;
capacity in workload/volume/weight as well as orders; real carrier freight
tariffs/contracts and invoice reconciliation; delivery deadlines/cut-off and
service levels; returns/cancellations; split-shipment policy decision with an
ADR; real pilot validation against historical dispatch decisions; privacy/access
controls and audit logging. Policy A was intentionally **not changed**.

## 2. Verification results executed (2026-12-22)

| Check | Command | Result |
| :--- | :--- | :--- |
| Python tests + coverage | `.venv/bin/python -m pytest -q --cov=logimind --cov=scripts --cov-fail-under=75` | **168 passed**, coverage **82.75%** (gate 75%; 1 third-party Starlette warning) |
| Ruff lint | `.venv/bin/python -m ruff check src scripts tests` | **All checks passed** |
| Canonical samples validation | `.venv/bin/python scripts/validate_dataset.py data/samples/` | **10 validated, 0 errors** |
| Real-world canonical validation | `.venv/bin/python scripts/validate_dataset.py data/real_world/` | **4 validated, 0 errors** |
| Real-world pipeline | `.venv/bin/python -m logimind.data.real_world.pipeline` | 112 orders / 85 SKUs; all valid; observed oracle FEASIBLE; infeasible oracle INFEASIBLE |
| Real-world experiments | `.venv/bin/python -m logimind.data.real_world.experiment` | all 4 scenarios + sensitivity completed; reports generated |
| Frontend typecheck | `npm --prefix src/frontend run typecheck` | success |
| Frontend Vitest coverage | `npm --prefix src/frontend run test:coverage` | **15 passed**; 95.13% stmts / 84.73% branches / 96.61% funcs / 97.61% lines |
| Playwright E2E | `npm --prefix src/frontend run test:e2e` | **13 passed** (10 existing + 3 real-world scenarios) |
| Raw integrity | pipeline SHA-256 verification | passed (hash constants matched local raw files) |

Real-world test files added:
- `tests/real_world/test_real_world_pipeline.py` (12 tests: manifest/hash,
  cleaning, missing data, duplicates, negative quantities, invalid SKU refs,
  missing inventory/routes, provenance schema compatibility, scenario validation,
  feasibility/solver invariants, experiment artifacts, minimal XLSX pipeline run).
- `tests/real_world/test_real_world_api.py` (4 tests: inline import/persist/list/
  detail/history, observed run, infeasible 422 + persisted run, invalid dataset
  rejection without persistence).
- `src/frontend/e2e/real-world.spec.js` (3 browser tests: derived dataset seed/
  select/compare/history/reload, observed run, infeasible error/compare statuses).

## 3. Files created / modified

Created:
- `src/logimind/data/__init__.py`
- `src/logimind/data/real_world/{__init__,xlsx_reader,transformer,scenarios,pipeline,experiment}.py`
- `tests/real_world/test_real_world_pipeline.py`
- `tests/real_world/test_real_world_api.py`
- `src/frontend/e2e/real-world.spec.js`
- `data/real_world/{real_online_retail_observed,real_online_retail_derived,real_online_retail_simulated,real_online_retail_infeasible}.json`
- `data/real_world/README.md`
- `reports/real-world-data/{EXISTING_DATA_AUDIT,DATASET_RESEARCH,TRANSFORMATION_SPEC,DATA_QUALITY_REPORT,EXPERIMENT_RESULTS,MODEL_REALISM_ASSESSMENT,FINAL_REPORT,RAW_DATA_MANIFEST}.md`
- `reports/real-world-data/{raw_data_manifest,transformation_stats,experiment_results,observed_orders_subset}.json`

Modified:
- `data/schema/dataset.schema.json` (backward-compatible optional metadata fields)
- `docs/data-dictionary.md` (document optional provenance metadata and extra
  registry guidance)
- `data/README.md` (`data/real_world/` documented separately from fixed samples)
- Raw files local only under `data/raw/uci_online_retail/` (git-ignored, untouched)

Policy A model code, solver logic, existing tests, existing datasets, and
existing benchmark results were not changed.

## 4. Reproduction commands

```bash
# 1. Acquire raw data (manual if needed; see RAW_DATA_MANIFEST.md)
#    online+retail.zip -> data/raw/uci_online_retail/; extract Online Retail.xlsx
# 2. Transform + validate + reports
python -m logimind.data.real_world.pipeline
python scripts/validate_dataset.py data/real_world/
# 3. Experiments
python -m logimind.data.real_world.experiment
# 4. Tests
python -m pytest -q --cov=logimind --cov=scripts --cov-fail-under=75
python -m ruff check src scripts tests
npm --prefix src/frontend run typecheck
npm --prefix src/frontend run test:coverage
npm --prefix src/frontend run test:e2e
```
