# Real-World Derived Datasets — UCI Online Retail

These canonical Policy A datasets were generated from **UCI Online Retail**
(Chen, D. (2015). Online Retail [Dataset]. UCI Machine Learning Repository.
https://doi.org/10.24432/C5BW33), licensed **CC BY 4.0**.

The raw workbook is stored locally under `data/raw/uci_online_retail/`
(git-ignored) and verified by SHA-256 before transformation. See
[`reports/real-world-data/RAW_DATA_MANIFEST.md`](../../reports/real-world-data/RAW_DATA_MANIFEST.md)
for source URLs, hashes, attribution, and manual download instructions.

| File | Scenario | Provenance summary |
| :--- | :--- | :--- |
| `real_online_retail_observed.json` | A. Observed order/SKU subset with single-origin structural completion | Orders/SKUs/quantities observed; single origin, zero-cost route placeholder, aggregate stock/capacity explicitly assumed/derived |
| `real_online_retail_derived.json` | B. Derived-data scenario | Observed orders/SKUs/quantities; virtual warehouses, round-robin stock/capacity, derived cost proxy |
| `real_online_retail_simulated.json` | C. Operational simulation | Observed orders/SKUs/quantities; seeded simulated warehouses/inventory/capacity/routes/costs |
| `real_online_retail_infeasible.json` | D. Controlled infeasible scenario | Observed orders/SKUs/quantities; virtual capacity deliberately n-1 |


All canonical files include `metadata` provenance fields (`source`, `source_url`,
`source_license`, `downloaded_at`, `data_period`, `is_synthetic`, `is_derived`,
`transformation_version`, `inventory_snapshot_at`, `currency`, `unit_system`,
`assumptions`, `limitations`, `field_provenance`). No `CustomerID` is exported.
None of these datasets contains observed warehouse inventory, warehouse capacity,
or observed freight cost.

Regenerate and validate:

```bash
python -m logimind.data.real_world.pipeline
python scripts/validate_dataset.py data/real_world/
python -m logimind.data.real_world.experiment
```

The intermediate observed-order extract is stored at
`reports/real-world-data/observed_orders_subset.json` (outside the canonical
directory so `validate_dataset.py data/real_world/` validates only canonical files).

## Olist second source (`data/real_world/olist/`)

Four additional canonical datasets are derived from the **Brazilian E-Commerce
Public Dataset by Olist** (CC BY-NC-SA 4.0), acquired via a public Hugging Face
mirror of the Kaggle files and hash-verified locally. Sellers are treated only as
explicitly labeled fulfillment-node proxies; multi-seller orders are excluded
under Policy A. See [`olist/README.md`](olist/README.md) and
`reports/real-world-data/OLIST_*.md`. Validate with
`python scripts/validate_dataset.py data/real_world/olist/`.

Usage rules: [`docs/data-usage-policy.md`](../../docs/data-usage-policy.md); attribution/notices: [`THIRD_PARTY_DATA_NOTICES.md`](../../THIRD_PARTY_DATA_NOTICES.md).

Full methodology and results:
[`reports/real-world-data/`](../../reports/real-world-data/).
