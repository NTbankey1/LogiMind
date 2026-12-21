# Transformation Specification — UCI Online Retail to LogiMind Policy A

Version: `1.0.0`  
Implementation: `src/logimind/data/real_world/`  
Canonical outputs: `data/real_world/`  
Reports: `reports/real-world-data/`

## 1. Source and scope

- Source: **UCI Online Retail** (Chen, 2015), CC BY 4.0, DOI
  `10.24432/C5BW33`, https://archive.ics.uci.edu/dataset/352/online+retail.
- Raw files are stored locally under `data/raw/uci_online_retail/` and are
  git-ignored. The pipeline verifies their SHA-256 against constants in
  `transformer.py` before processing:
  - `online+retail.zip`: `f5385cbb54bbebf7196389109c6b0621faab0c304e3702548165e71c84aede8b`
  - `Online Retail.xlsx`: `43465a06f2ccf7c8b5bd2892bc7defb52f97487934fe93b16ae4c3936424676d`
- Raw files are **never modified**. `xlsx_reader.py` reads the workbook as a ZIP
  of XML streams with the Python standard library (`zipfile`, `xml.etree`) to avoid
  adding spreadsheet dependencies.

## 2. Pipeline stages (implemented in order)

### Stage 1 — Load raw source data
`xlsx_reader.read_xlsx_dicts()` streams `xl/worksheets/sheet1.xml` and resolves
`xl/sharedStrings.xml`. The verified header is:
`InvoiceNo, StockCode, Description, Quantity, InvoiceDate, UnitPrice, CustomerID,
Country` (541,909 data rows).

### Stage 2 — Inspect columns and data types
`transformer.clean_source_rows()` records raw row counts, empty/missing counts per
column, numeric/date parse failures, and clean-row totals. Observed types:
- InvoiceNo: string/integer-like transaction ID;
- StockCode: string product code;
- Description: string product name;
- Quantity: numeric (integer quantities in the workbook, including negatives);
- InvoiceDate: Excel serial number converted with epoch 1899-12-30;
- UnitPrice: numeric GBP;
- CustomerID: numeric-like customer identifier (never exported);
- Country: string customer country.

### Stage 3 — Clean invalid records (line-level)
Rows are rejected, in order, with counters in `quality_stats`:
1. Missing any of InvoiceNo, StockCode, Quantity, InvoiceDate, UnitPrice
   (`missing_core_field`).
2. Cancellation invoices whose InvoiceNo starts with `c`/`C`
   (`cancellation_invoice`: 9,288 rows).
3. Invalid numeric Quantity/UnitPrice (`invalid_numeric_value`).
4. Quantity `<= 0` (`non_positive_quantity`: 1,336 rows).
5. UnitPrice `<= 0` (`non_positive_unit_price`: 1,181 rows).
6. StockCode not matching product pattern `^\d{5}[A-Za-z]{0,3}$`
   (`non_product_stock_code`: 2,379 rows such as `POST`, `DOT`, `M`, `C2`,
   `BANK CHARGES`, `AMAZONFEE`).
7. Invalid Excel date (`invalid_invoice_date`).

Result: 527,725 clean product lines across 19,773 invoices and 3,900 product codes.

### Stage 4 — Handle missing values
- `CustomerID` missing in 135,080 raw rows: counted, then dropped; never exported.
- `Description` missing: counted; SKU name falls back to `Product <StockCode>` if a
  selected product code has no observed description (fallback count recorded in
  quality stats; 0 selected SKUs needed fallback in this subset).
- `Country` missing: treated as `Unknown` for aggregate statistics only; not
  written to canonical orders.
- Missing numeric/date core fields cause line rejection (Stage 3), not silent
  imputation.

### Stage 5 — Normalize order IDs and product IDs
- Order ID: `INV-` + uppercase InvoiceNo with non-alphanumeric runs collapsed to
  `-` (e.g. `536365` → `INV-536365`).
- SKU ID: `OR-` + uppercase StockCode with same safe normalization
  (e.g. `85123a` → `OR-85123A`).
- IDs are unique-checked in scenario builders (`_ensure_unique_orders`) and by the
  canonical validator.

### Stage 6 — Anonymize personal information
- `CustomerID` is never included in canonical datasets or the intermediate
  observed subset file.
- No customer-level address, name, or individual transaction row is committed.
- Output is aggregated at invoice/order level using transaction and product IDs.
- `Country` is kept only as aggregate counts in `DATA_QUALITY_REPORT.md`, not
  linked to a customer.

### Stage 7 — Normalize quantities and units
- Quantity is converted to an integer; only positive integer-source quantities
  remain. Quantities remain product-unit counts (not weight/volume).
- UnitPrice remains GBP per unit; observed merchandise value per order is
  `sum(UnitPrice * Quantity)` in GBP and is stored only in the intermediate
  observed subset for derived shipping-cost assumptions, not as canonical order
  price.

### Stage 8 — Construct order–SKU relationships
- Clean lines are grouped by InvoiceNo within the analysis window
  (2011-11-01 00:00:00 to 2011-12-01 00:00:00).
- Duplicate `(InvoiceNo, StockCode)` line pairs are summed into one order–SKU
  quantity (10,469 extra duplicate rows in full clean data; 2,713 in window).
- Each invoice becomes one order with a non-empty `items` map; order timestamp is
  the earliest line timestamp in that invoice.

### Stage 9 — Warehouse/seller relationships
- The source has no warehouse/seller/facility identifiers or locations.
- No real facility relationship is fabricated. Scenario B/C/D use explicitly
  virtual facilities labeled in names and metadata; Scenario A uses a single
  structural origin placeholder.

### Stage 10 — Shipping costs with explicit provenance
- Source has no shipping/freight cost field. No observed freight is fabricated.
- Scenario A: `0.0` placeholder on the single structural origin, explicitly not
  free shipping.
- Scenario B: deterministic derived proxy in GBP:
  `max(1.0, 0.05 * merchandise_value_gbp * (1 + 0.15 * warehouse_index)
  + 0.50 * total_quantity
  + ((sum(ord(c) for c in order_id) + 17 * warehouse_index) mod 11) * 0.35)`,
  rounded to 2 decimals. Every warehouse route is present.
- Scenario C: seeded simulation:
  `max(1.0, 0.04 * merchandise_value_gbp * (1 + 0.12 * warehouse_index)
  + 0.45 * total_quantity + Uniform(0,5))`, rounded to 2 decimals; the hidden
  feasible route is always present; other routes omitted with probability 10%.
- Scenario D: same deterministic formula as B with two virtual warehouses.

### Stage 11 — Inventory and capacity construction
The source has no inventory snapshot and no warehouse capacity.
- Scenario A: capacity = observed order count (112); inventory per SKU = observed
  aggregate demand. Labeled derived structural completion, not observed stock.
- Scenario B: orders sorted by `order_id` are assigned round-robin to 4 virtual
  warehouses; inventory = assigned SKU demand plus
  `ceil(0.10 * demand)` buffer for positive demand (0 otherwise); capacity =
  assigned order count + `ceil(0.10 * count)`. Labeled derived.
- Scenario C: `random.Random(20261222)` assigns each order to one of 4 virtual
  warehouses; inventory = hidden assigned demand + `UniformInteger(0,5)` when
  positive; capacity = hidden assigned count + `UniformInteger(0, max(1, n//20))`.
  Hidden assignment guarantees a feasible complete allocation exists. Labeled
  simulated.
- Scenario D: 2 virtual warehouses, total capacity = `n - 1` orders (n = 12), each
  warehouse inventory = total observed SKU demand. Labeled derived/simulated and
  controlled infeasible.

### Stage 12 — Transform into canonical schema
Outputs follow `data/schema/dataset.schema.json` (`schema_version: "1.0"`,
`policy: "A"`, `skus`, `warehouses`, `orders`). Optional `metadata` was extended
in a backward-compatible additive way (same schema version) with optional fields:
`source`, `source_url`, `source_license`, `downloaded_at`, `data_period`,
`is_synthetic`, `is_derived`, `transformation_version`, `inventory_snapshot_at`,
`currency`, `unit_system`, `scenario_type`, `assumptions`, `limitations`,
`field_provenance` (`observed`/`derived`/`simulated`/`assumed` arrays), and
`subset_rule`. Existing fixtures without these fields still validate.

### Stage 13 — Schema validation
Every generated dataset is validated with `scripts.validate_dataset.validate_dataset_data`
(JSON Schema Draft 2020-12 plus strict cross-record checks). Generated files:
- `data/real_world/real_online_retail_observed.json`
- `data/real_world/real_online_retail_derived.json`
- `data/real_world/real_online_retail_simulated.json`
- `data/real_world/real_online_retail_infeasible.json`

### Stage 14 — Business-rule validation
The same canonical validator checks Policy A integrity: unique IDs, complete
inventory mappings, valid SKU/warehouse references, positive integer quantities,
finite non-negative costs, no Policy B fields. Additional tests mutate copies of
real-world datasets to prove rejection of unknown SKU, negative quantity, missing
inventory key, unknown route warehouse, duplicate order ID, and undeclared
metadata.

### Stage 15 — Feasibility analysis
`pipeline._validate_and_analyze` records necessary conditions (total capacity,
per-SKU supply >= demand, every order has at least one route) and runs the
exhaustive oracle for small datasets (<=20 orders or one warehouse):
- observed: `FEASIBLE`
- derived: `NOT_ENUMERATED_LARGE` (necessary conditions pass; solver OPTIMAL in
  experiments)
- simulated: `NOT_ENUMERATED_LARGE` (necessary conditions pass; solver OPTIMAL)
- infeasible: `INFEASIBLE` (capacity n-1 proof; oracle exhausted states)

### Stage 16 — Transformation reports
The pipeline writes:
- `reports/real-world-data/RAW_DATA_MANIFEST.md` and `raw_data_manifest.json`
- `reports/real-world-data/DATA_QUALITY_REPORT.md`
- `reports/real-world-data/transformation_stats.json`
- `reports/real-world-data/observed_orders_subset.json` (intermediate observed
  order facts, not a canonical dataset, no CustomerID)

## 3. Deterministic observed subset rule

From the November 2011 window:
1. 2,751 clean invoices exist.
2. Keep invoices with at most 3 distinct product SKUs and total quantity <= 50:
   247 candidate invoices.
3. Rank product SKUs by number of candidate invoices (descending, tie-break SKU
   code); keep top 100 SKUs.
4. Keep candidate invoices whose SKU set is a subset of the top 100; sort by
   earliest invoice timestamp then InvoiceNo; take the first 200 (all 112 eligible
   were selected).

Selected subset: **112 orders, 85 SKUs, 157 order–SKU lines, 2,005 units**,
order units range 1–50, observed period 2011-11-01T15:48:00 to
2011-11-30T14:21:00, observed merchandise value £6,875.16.

## 4. Four scenario classifications (never mixed)

| Dataset ID | Scenario | Observed fields | Derived/simulated/assumed fields | Flags |
| :--- | :--- | :--- | :--- | :--- |
| `real_online_retail_observed` | A. Observed subset + minimal structural completion | invoice/order IDs, SKU IDs/names, quantities | derived aggregate stock/capacity; assumed single UK origin and 0.0 route placeholder | `is_synthetic=false`, `is_derived=false` |
| `real_online_retail_derived` | B. Derived-data | order/SKU/quantity | 4 virtual warehouses, round-robin stock/capacity with 10% buffers, derived route cost formula | `is_synthetic=false`, `is_derived=true` |
| `real_online_retail_simulated` | C. Operational simulation | order/SKU/quantity | 4 simulated warehouses, seeded inventory/capacity/route costs/availability (seed 20261222) | `is_synthetic=true`, `is_derived=true` |
| `real_online_retail_infeasible` | D. Controlled infeasible | 12 observed orders/SKUs/quantities | 2 virtual warehouses, capacity total n-1, total-demand inventory, derived route costs | `is_synthetic=true`, `is_derived=true` |

## 5. Reproduction

```bash
# Requires local raw files (see RAW_DATA_MANIFEST.md; data/raw is git-ignored)
python -m logimind.data.real_world.pipeline

# Validate generated canonical datasets
python scripts/validate_dataset.py data/real_world/

# Run the reproducible experiments and regenerate EXPERIMENT_RESULTS.md/json
python -m logimind.data.real_world.experiment

# Run real-world tests (plus full repository tests)
python -m pytest tests/real_world -v
```

The pipeline is deterministic: sorted IDs/ties and fixed constants/seeds produce
identical canonical JSON and statistics across runs on the same Python version.

## 6. License and provenance obligations

- Attribution: Chen, D. (2015). Online Retail [Dataset]. UCI Machine Learning
  Repository. https://doi.org/10.24432/C5BW33.
- License: CC BY 4.0. Derived canonical datasets retain `source`, `source_url`,
  `source_license`, `downloaded_at`, and attribution is recorded in the manifest
  and dataset README.
- Raw workbook is not committed; derived datasets are committed under
  `data/real_world/` with explicit provenance metadata and no customer-level IDs.
