# Data Sources and Provenance: LogiMind

> **Status:** Authoritative source register
> **Field-level contract:** [`docs/data-dictionary.md`](data-dictionary.md)
> **Dataset catalogue and commands:** [`data/README.md`](../data/README.md)
> **Real-world reports:** [`reports/real-world-data/`](../reports/real-world-data/)
> **Usage rules:** [`docs/data-usage-policy.md`](data-usage-policy.md)
> **Third-party notices:** [`THIRD_PARTY_DATA_NOTICES.md`](../THIRD_PARTY_DATA_NOTICES.md)

This document records **where every dataset in the repository comes from**, what
is observed versus derived, simulated, or assumed, and which license applies. It
is the single place to check whether a number in LogiMind is real data,
synthetic fixture data, or a constructed assumption.

**Bottom line:** LogiMind ships two kinds of data:

1. **Synthetic, repository-authored Policy A fixtures** under `data/samples/`
   (plus the non-Policy-A legacy demo under `data/legacy/`). These are **not**
   real company data.
2. **Real-world-derived canonical datasets** under `data/real_world/` and
   `data/real_world/olist/`, built from two public datasets — **UCI Online
   Retail** (CC BY 4.0) and **Olist Brazilian E-Commerce** (CC BY-NC-SA 4.0).
   Even these combine observed order/SKU facts with explicitly marked derived,
   simulated, or assumed warehouse/inventory/capacity/cost fields.

No dataset in this repository contains observed multi-warehouse inventory
snapshots, observed warehouse order capacity, or internal company logistics
data. The raw source files are stored only locally under the git-ignored
`data/raw/` directory and are not committed.

---

## 1. Quick source register

| Source ID | Kind | Origin / URL | License | Raw files (local, git-ignored) | Canonical outputs | Reports / manifests |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Synthetic fixtures | Repository-authored / generated | `scripts/generate_dataset.py` and hand-built JSON | Repository MIT License | None needed | `data/samples/*.json` (10 files) | [`data/README.md`](../data/README.md), [`scripts/README.md`](../scripts/README.md) |
| Legacy demo | Repository-authored synthetic | `scripts/validate_orders.py` fixture | Repository MIT License | None needed | `data/legacy/benchmark_data.json` (**not Policy A**) | [`docs/data-dictionary.md` §10](data-dictionary.md#10-legacy-artifacts) |
| `uci_online_retail` | Real transaction data + derived/simulated scenarios | UCI ML Repository dataset 352 — https://archive.ics.uci.edu/dataset/352/online+retail (DOI `10.24432/C5BW33`) | **CC BY 4.0** | `data/raw/uci_online_retail/online+retail.zip`, `Online Retail.xlsx` | `data/real_world/real_online_retail_{observed,derived,simulated,infeasible}.json` | [`RAW_DATA_MANIFEST.md`](../reports/real-world-data/RAW_DATA_MANIFEST.md), [`raw_data_manifest.json`](../reports/real-world-data/raw_data_manifest.json), [`DATA_QUALITY_REPORT.md`](../reports/real-world-data/DATA_QUALITY_REPORT.md), [`EXPERIMENT_RESULTS.md`](../reports/real-world-data/EXPERIMENT_RESULTS.md), [`FINAL_REPORT.md`](../reports/real-world-data/FINAL_REPORT.md) |
| `olist_brazilian_ecommerce` | Real marketplace transaction data (via public mirror) + derived/simulated scenarios | Kaggle original — https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce; acquired via Hugging Face mirror — https://huggingface.co/datasets/aviahYadler/Olist_Ecommerce_Dataset | **CC BY-NC-SA 4.0** | `data/raw/olist_brazilian_ecommerce/*.csv` (6 CSVs) | `data/real_world/olist/real_olist_{observed,derived,simulated,infeasible}.json` | [`OLIST_RAW_DATA_MANIFEST.md`](../reports/real-world-data/OLIST_RAW_DATA_MANIFEST.md), [`olist_raw_data_manifest.json`](../reports/real-world-data/olist_raw_data_manifest.json), [`OLIST_DATA_QUALITY_REPORT.md`](../reports/real-world-data/OLIST_DATA_QUALITY_REPORT.md), [`OLIST_EXPERIMENT_RESULTS.md`](../reports/real-world-data/OLIST_EXPERIMENT_RESULTS.md), [`OLIST_FINAL_REPORT.md`](../reports/real-world-data/OLIST_FINAL_REPORT.md) |

---

## 2. Synthetic repository fixtures (`data/samples/` and `data/legacy/`)

These files are created by this project for regression testing and solver
demonstrations. Their numbers are **synthetic**, not observed from any company.

| File | Origin | Provenance note |
| :--- | :--- | :--- |
| `samples/sample_small.json` | Hand-built reviewable fixture | Minimal Policy A example; not derived from real data. |
| `samples/sample_medium.json` | `scripts/generate_dataset.py`, seed `20261111` (4 warehouses / 20 orders / 5 SKUs) | Deterministically generated feasible fixture. |
| `samples/sample_large.json` | `scripts/generate_dataset.py`, seed `20261112` (8 warehouses / 60 orders / 10 SKUs) | Deterministically generated feasible fixture. |
| `samples/sample_infeasible.json` | Hand-built | Structurally valid, mathematically infeasible (total capacity 2 for 3 orders). |
| `samples/edge_*.json` (6 files) | Hand-built edge cases | Tight capacity, tight inventory, equal costs, zero stock, unavailable route, infeasible stock. |
| `legacy/benchmark_data.json` | Legacy prototype fixture | Used only by `scripts/validate_orders.py`; **not Policy A** and must not be fed to the Policy A solver/API. |

Repository-generated synthetic fixtures carry `metadata.generator` and, where
applicable, `metadata.seed`. The synthetic edge cases are identified as
synthetic by their origin and documentation; they do not contain observed
real-world records. Details are in [`data/README.md`](../data/README.md).

---

## 3. UCI Online Retail (`uci_online_retail`)

### 3.1 Source and license

- **Dataset:** Online Retail (UCI Machine Learning Repository, dataset 352)
- **Creator / attribution:** Chen, D. (2015). *Online Retail* [Dataset]. UCI
  Machine Learning Repository. https://doi.org/10.24432/C5BW33.
- **Source URL:** https://archive.ics.uci.edu/dataset/352/online+retail
- **Direct download used:** https://archive.ics.uci.edu/static/public/352/online+retail.zip
- **License:** CC BY 4.0 (Creative Commons Attribution 4.0 International)
- **Downloaded locally:** 2026-12-22

### 3.2 Local raw files and verified hashes

Raw files live only in `data/raw/uci_online_retail/` (git-ignored, never
committed). The pipeline verifies these SHA-256 hashes before transforming:

| File | Size (bytes) | SHA-256 |
| :--- | ---: | :--- |
| `online+retail.zip` | 23,715,478 | `f5385cbb54bbebf7196389109c6b0621faab0c304e3702548165e71c84aede8b` |
| `Online Retail.xlsx` | 23,715,344 | `43465a06f2ccf7c8b5bd2892bc7defb52f97487934fe93b16ae4c3936424676d` |

The raw workbook has 541,909 transactional rows (2010-12-01 to 2011-12-09)
covering a single UK-based online retailer. It contains **no** warehouse IDs,
facilities, inventory snapshots, warehouse capacity, freight cost, delivery
deadlines, package weights, or dimensions. `CustomerID` is dropped during
transformation and never exported.

### 3.3 Canonical outputs and what is really observed

| File | Scenario (`metadata.scenario_type`) | `is_synthetic` / `is_derived` | Observed vs constructed |
| :--- | :--- | :--- | :--- |
| `data/real_world/real_online_retail_observed.json` | `observed_data_subset` | `false` / `false` | Orders, SKUs, quantities, timestamps and invoice structure are observed (cleaned November 2011 subset: 112 orders, 85 SKUs, 157 lines, 2,005 units). Single origin `ORIGIN-UK` is a structural assumption; capacity = order count and inventory = aggregate demand are schema-completion assumptions; shipping cost `0.0` is a placeholder, **not free shipping**. |
| `data/real_world/real_online_retail_derived.json` | `derived_data` | `false` / `true` | Observed order/SKU/quantity data; four virtual warehouses, round-robin stock/capacity (+10% buffer), and a deterministic shipping-cost proxy formula are **derived**. Not observed facilities or freight. |
| `data/real_world/real_online_retail_simulated.json` | `operational_simulation` | `true` / `true` | Observed orders; warehouses, hidden assignment, capacity, inventory, route omissions and costs are **simulated** with seed `20261222`. |
| `data/real_world/real_online_retail_infeasible.json` | `controlled_infeasible` | `true` / `true` | Observed orders; two virtual warehouses with total capacity = orders − 1 deliberately create infeasibility. |

**Deterministic subset rule (all four files):** November 2011 invoices with
1–3 distinct product SKUs and total quantity ≤ 50; top 100 SKUs by invoice
frequency; first 200 invoices sorted by timestamp then `InvoiceNo` (112 selected).
Cleaning excludes cancellation invoices, non-positive quantities/prices, and
non-product stock codes. Intermediate observed extract:
[`reports/real-world-data/observed_orders_subset.json`](../reports/real-world-data/observed_orders_subset.json).

### 3.4 Reports, code, and reproduction

- Transformation/experiment code: `src/logimind/data/real_world/`
  (`transformer.py`, `scenarios.py`, `pipeline.py`, `experiment.py`,
  `xlsx_reader.py`).
- Methodology and results: [`TRANSFORMATION_SPEC.md`](../reports/real-world-data/TRANSFORMATION_SPEC.md),
  [`DATA_QUALITY_REPORT.md`](../reports/real-world-data/DATA_QUALITY_REPORT.md),
  [`EXPERIMENT_RESULTS.md`](../reports/real-world-data/EXPERIMENT_RESULTS.md),
  [`MODEL_REALISM_ASSESSMENT.md`](../reports/real-world-data/MODEL_REALISM_ASSESSMENT.md),
  [`FINAL_REPORT.md`](../reports/real-world-data/FINAL_REPORT.md).

```bash
# Requires the verified raw files in data/raw/uci_online_retail/
python -m logimind.data.real_world.pipeline
python scripts/validate_dataset.py data/real_world/
python -m logimind.data.real_world.experiment
```

Canonical files include attribution and provenance in `metadata` and are
redistributed under the same CC BY 4.0 license.

---

## 4. Olist Brazilian E-Commerce (`olist_brazilian_ecommerce`)

### 4.1 Source, acquisition path, and license

- **Dataset:** Brazilian E-Commerce Public Dataset by Olist
- **Original source:** https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce
- **Public mirror actually used:** https://huggingface.co/datasets/aviahYadler/Olist_Ecommerce_Dataset
- **Why the mirror:** Direct Kaggle download required login and the archive
  exceeded the local browser download limit; the six individual CSVs were
  acquired from the public mirror. Row counts match the documented Olist tables,
  but hashes could only be verified against the mirror copies — independent
  verification against Kaggle was not possible without authenticated access.
- **License:** CC BY-NC-SA 4.0 (Attribution-NonCommercial-ShareAlike 4.0
  International)
- **Downloaded locally:** 2026-12-22

### 4.2 Local raw files and verified hashes

Raw CSVs live only in `data/raw/olist_brazilian_ecommerce/` (git-ignored, never
committed):

| File | Rows | Size (bytes) | SHA-256 |
| :--- | ---: | ---: | :--- |
| `olist_orders_dataset.csv` | 99,441 | 17,654,914 | `8df58ef3d2d7e9944010f7beecd9b75367f5588ec6e3c91cec19ae3345ef9ecf` |
| `olist_order_items_dataset.csv` | 112,650 | 15,438,671 | `0bc4d068c4fe38cbb01bd90e8746e3c613fe7b4baef75fab7b0e329701c3e279` |
| `olist_products_dataset.csv` | 32,951 | 2,379,446 | `3e6569628a17fbc75fd206ee357b59e20364b9afa90f5b6cd5b4d624c58aa9cc` |
| `olist_sellers_dataset.csv` | 3,095 | 174,703 | `1f643d2b950373b85735e7794b20986f528d7a000432e7c6f9bcbb44d0846a0e` |
| `olist_customers_dataset.csv` | 99,441 | 9,033,957 | `983a422239e1712ded753b3bf9ecf47dc73f144d306029dcfa99e70a226883d2` |
| `product_category_name_translation.csv` | 71 | 2,613 | `a81f0d1f27b27e7293f761bc79e3ce8f348ee39c4b3ed3e49bde38f478586278` |

### 4.3 Canonical outputs and what is really observed

| File | Scenario (`metadata.scenario_type`) | `is_synthetic` / `is_derived` | Observed vs constructed |
| :--- | :--- | :--- | :--- |
| `data/real_world/olist/real_olist_observed.json` | `observed_data_subset` | `false` / `false` | Orders, SKUs, seller IDs, item units and actual-seller `freight_value` (BRL) are observed for 120 single-seller delivered 2017 orders (32 SKUs, 4 sellers; freight total BRL 2,936.19). The actual seller is the only available route. Sellers are **fulfillment-node proxies, not observed warehouses**; per-seller stock and capacity are schema-completion assumptions. |
| `data/real_world/olist/real_olist_derived.json` | `derived_data` | `false` / `true` | Observed orders/SKUs and actual-seller freight; alternative seller routes use a derived state-pair freight proxy (335 observed state pairs) adjusted by product weight, plus round-robin derived stock/capacity (+10%). Alternative route costs are **not observed quotes**. |
| `data/real_world/olist/real_olist_simulated.json` | `operational_simulation` | `true` / `true` | Observed orders/SKUs; seller capacity, inventory, route availability and costs are **simulated** with seed `20261223`. |
| `data/real_world/olist/real_olist_infeasible.json` | `controlled_infeasible` | `true` / `true` | 12 observed orders, two virtual seller nodes, total capacity = orders − 1 (deliberate infeasibility). |

**Selection rule:** delivered, single-seller orders purchased in 2017 with ≤ 3
item rows and ≤ 3 distinct products, sellers in SP/RJ/MG/RS, products restricted
to top 100 by candidate-order frequency, first 30 orders per seller. Multi-seller
orders (1,278 in the raw data) are excluded because Policy A forbids splitting
an order. No `customer_id`, `customer_unique_id`, zip prefix, or city is exported
in canonical datasets; only coarse state codes are used internally for derived
route-cost modeling. Intermediate observed extract:
[`reports/real-world-data/olist_observed_subset.json`](../reports/real-world-data/olist_observed_subset.json).

### 4.4 Reports, code, and reproduction

- Pipeline/experiment code: `src/logimind/data/real_world/olist.py`,
  `olist_pipeline.py`, `olist_experiment.py`.
- Methodology and results: [`OLIST_RAW_DATA_MANIFEST.md`](../reports/real-world-data/OLIST_RAW_DATA_MANIFEST.md),
  [`OLIST_DATA_QUALITY_REPORT.md`](../reports/real-world-data/OLIST_DATA_QUALITY_REPORT.md),
  [`OLIST_EXPERIMENT_RESULTS.md`](../reports/real-world-data/OLIST_EXPERIMENT_RESULTS.md),
  [`OLIST_FINAL_REPORT.md`](../reports/real-world-data/OLIST_FINAL_REPORT.md).

```bash
# Requires the verified raw CSVs in data/raw/olist_brazilian_ecommerce/
python -m logimind.data.real_world.olist_pipeline
python scripts/validate_dataset.py data/real_world/olist/
python -m logimind.data.real_world.olist_experiment
```

Canonical Olist-derived files carry attribution and provenance in `metadata` and
inherit the **CC BY-NC-SA 4.0** license (non-commercial, share-alike).

---

## 5. How to read provenance inside a dataset file

Every real-world canonical dataset stores its source note in `metadata` (schema
`1.0`, fields defined in [`docs/data-dictionary.md` §8](data-dictionary.md#8-schema-versioning)):

```json
{
  "metadata": {
    "source": "UCI Online Retail",
    "source_url": "https://archive.ics.uci.edu/dataset/352/online+retail",
    "source_license": "CC BY 4.0 (Creative Commons Attribution 4.0 International)",
    "downloaded_at": "2026-12-22",
    "data_period": "2011-11-01/2011-11-30",
    "is_synthetic": false,
    "is_derived": false,
    "transformation_version": "1.0.0",
    "scenario_type": "observed_data_subset",
    "currency": "GBP",
    "field_provenance": {
      "observed": ["order_id", "sku", "quantity", "..."],
      "derived": ["..."],
      "simulated": ["..."],
      "assumed": ["..."]
    },
    "assumptions": ["..."],
    "limitations": ["..."]
  }
}
```

| Provenance label | Meaning |
| :--- | :--- |
| `observed` | Taken directly from the public source after cleaning/filtering, with no invented values. |
| `derived` | Computed deterministically from observed fields or a documented formula; not directly present in the source. |
| `simulated` | Generated with a documented seed to create a controlled scenario. |
| `assumed` | Structural or placeholder choice required to satisfy the Policy A contract, not a factual claim. |

Top-level flags give a quick classification:

- `is_synthetic: false`, `is_derived: false` — observed-only scenario (still may
  contain schema-completion assumptions listed in `field_provenance.assumed`).
- `is_synthetic: false`, `is_derived: true` — observed order core + derived
  facilities/stock/capacity/cost proxies.
- `is_synthetic: true`, `is_derived: true` — simulated or deliberately
  infeasible scenario built on observed orders.

Synthetic fixtures in `data/samples/` use `metadata.generator` / `metadata.seed`
and are not real data. Do not describe any fixture or derived scenario as
"real logistics data".

---

## 6. Licensing and distribution rules

The full mandatory rules, attribution templates, prohibited uses, and
pre-commit checklist are in [`docs/data-usage-policy.md`](data-usage-policy.md).
Third-party attribution and modification notices are in
[`THIRD_PARTY_DATA_NOTICES.md`](../THIRD_PARTY_DATA_NOTICES.md).

- The repository's MIT License (`LICENSE`) covers LogiMind code and original
  synthetic fixtures; it does **not** relicense third-party datasets.
- **UCI Online Retail** canonical files: CC BY 4.0 — attribution to Chen, D.
  (2015), DOI `10.24432/C5BW33`, is retained in manifests and metadata.
- **Olist** canonical files: CC BY-NC-SA 4.0 — attribution, non-commercial use,
  and share-alike apply. Raw CSVs are not committed.
- Raw source files under `data/raw/` are git-ignored and must not be committed
  or uploaded to external services. Do not send private or licensed data to
  third-party/public services.
- Do not add customer-level identifiers (Olist `customer_id`,
  `customer_unique_id`, address/zip, or UCI `CustomerID`) to committed files.

---

## 7. Verification

```bash
# Manifests and hashes are recorded in:
#   reports/real-world-data/raw_data_manifest.json
#   reports/real-world-data/olist_raw_data_manifest.json

# Validate every committed canonical dataset (samples + UCI + Olist):
python scripts/validate_dataset.py data/samples/
python scripts/validate_dataset.py data/real_world/
python scripts/validate_dataset.py data/real_world/olist/

# Automated provenance and pipeline tests:
python -m pytest tests/real_world/ -q
```

See also [`reports/real-world-data/EXISTING_DATA_AUDIT.md`](../reports/real-world-data/EXISTING_DATA_AUDIT.md)
and [`DATASET_RESEARCH.md`](../reports/real-world-data/DATASET_RESEARCH.md) for
the dataset audit and candidate-public-dataset research.
