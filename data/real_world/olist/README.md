# Olist Derived Datasets — Brazilian E-Commerce Public Dataset by Olist

Source: **Brazilian E-Commerce Public Dataset by Olist** (Kaggle:
https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), license
**CC BY-NC-SA 4.0** (Attribution-NonCommercial-ShareAlike).

Raw CSV files were acquired from the public Hugging Face mirror
`aviahYadler/Olist_Ecommerce_Dataset`, stored locally under
`data/raw/olist_brazilian_ecommerce/` (git-ignored), and hash-verified before
transformation. Row counts match the documented Olist tables (orders 99,441;
items 112,650; products 32,951; sellers 3,095; customers 99,441; category
translations 71). See
[`reports/real-world-data/OLIST_RAW_DATA_MANIFEST.md`](../../../reports/real-world-data/OLIST_RAW_DATA_MANIFEST.md)
for URLs, hashes, license, attribution, and manual download procedure.

| File | Scenario | Provenance summary |
| :--- | :--- | :--- |
| `real_olist_observed.json` | A. Observed single-seller actual routes/freight | Observed orders/SKUs/seller IDs/freight; actual seller only route; minimal structural stock/capacity derived |
| `real_olist_derived.json` | B. Derived multi-seller network | Observed orders/SKUs and actual-seller freight; alternative seller routes, stock, capacity derived |
| `real_olist_simulated.json` | C. Seeded operational simulation | Observed orders/SKUs plus simulated seller inventory/capacity/routes/costs (seed 20261223) |
| `real_olist_infeasible.json` | D. Controlled infeasible scenario | 12 observed orders, 2 seller nodes, total capacity n-1 |

Important: **sellers are marketplace merchants, not Olist warehouses**. Multi-seller
orders (1,278 in the raw data, 1.3%) are excluded from the Policy A allocation
subset because Policy A forbids splitting an order. Olist has no warehouse
inventory snapshots or order-count capacity; all such fields are explicitly
derived/simulated. No `customer_id`, `customer_unique_id`, zip prefix, or city is
exported in canonical datasets. These datasets inherit the CC BY-NC-SA 4.0
license of the source and must not be treated as observed warehouse cost data.

Regenerate and validate:

```bash
python -m logimind.data.real_world.olist_pipeline
python scripts/validate_dataset.py data/real_world/olist/
python -m logimind.data.real_world.olist_experiment
```

Usage rules: [`docs/data-usage-policy.md`](../../../docs/data-usage-policy.md); attribution/notices: [`THIRD_PARTY_DATA_NOTICES.md`](../../../THIRD_PARTY_DATA_NOTICES.md).

Reports:
- [`OLIST_DATA_QUALITY_REPORT.md`](../../../reports/real-world-data/OLIST_DATA_QUALITY_REPORT.md)
- [`OLIST_EXPERIMENT_RESULTS.md`](../../../reports/real-world-data/OLIST_EXPERIMENT_RESULTS.md)
- [`OLIST_FINAL_REPORT.md`](../../../reports/real-world-data/OLIST_FINAL_REPORT.md)
