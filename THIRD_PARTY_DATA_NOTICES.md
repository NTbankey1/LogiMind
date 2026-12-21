# Third-Party Data Notices

LogiMind's source code and originally authored synthetic fixtures are licensed
under the repository's [MIT License](LICENSE). The MIT License does **not**
relicense third-party datasets. This file records attribution, license terms,
and modifications for the third-party data used to build canonical datasets in
`data/real_world/` and `data/raw/` (local only).

Usage rules for contributors and downstream users:
[`docs/data-usage-policy.md`](docs/data-usage-policy.md). Source register,
raw-file hashes, and per-dataset provenance:
[`docs/data-sources.md`](docs/data-sources.md).

---

## 1. UCI Online Retail

- **Dataset:** Online Retail
- **Creator / attribution:** Chen, D. (2015). *Online Retail* [Dataset]. UCI
  Machine Learning Repository. https://doi.org/10.24432/C5BW33.
- **Source:** https://archive.ics.uci.edu/dataset/352/online+retail
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0) —
  https://creativecommons.org/licenses/by/4.0/
- **Downloaded locally:** 2026-12-22
- **Canonical files in this repository:**
  - `data/real_world/real_online_retail_observed.json`
  - `data/real_world/real_online_retail_derived.json`
  - `data/real_world/real_online_retail_simulated.json`
  - `data/real_world/real_online_retail_infeasible.json`
- **Raw files:** `data/raw/uci_online_retail/` (git-ignored; not distributed
  in this repository). Hashes and acquisition details:
  [`reports/real-world-data/RAW_DATA_MANIFEST.md`](reports/real-world-data/RAW_DATA_MANIFEST.md)
  and [`raw_data_manifest.json`](reports/real-world-data/raw_data_manifest.json).

**Modifications made by LogiMind:** cleaned cancellations, non-positive
quantities/prices, and non-product stock codes; dropped `CustomerID`; selected
a deterministic November 2011 subset; mapped invoices/SKUs to the Policy A
schema; added derived or simulated warehouse, inventory, capacity, route, and
shipping-cost fields for scenarios B/C/D; created a controlled infeasible
scenario; recorded provenance metadata. These modifications were made by
LogiMind, not by the dataset creator, and do not imply endorsement by the
creator or UCI.

**Required attribution when redistributing:** retain the citation and DOI above,
link to CC BY 4.0, indicate that changes were made, and retain this notice or
an equivalent attribution notice.

---

## 2. Brazilian E-Commerce Public Dataset by Olist

- **Dataset:** Brazilian E-Commerce Public Dataset by Olist
- **Attribution:** Brazilian E-Commerce Public Dataset by Olist (Kaggle:
  `olistbr/brazilian-ecommerce`).
- **Original source:** https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce
- **Public mirror used for acquisition:** https://huggingface.co/datasets/aviahYadler/Olist_Ecommerce_Dataset
- **License:** Creative Commons Attribution-NonCommercial-ShareAlike 4.0
  International (CC BY-NC-SA 4.0) —
  https://creativecommons.org/licenses/by-nc-sa/4.0/
- **Downloaded locally:** 2026-12-22
- **Canonical files in this repository:**
  - `data/real_world/olist/real_olist_observed.json`
  - `data/real_world/olist/real_olist_derived.json`
  - `data/real_world/olist/real_olist_simulated.json`
  - `data/real_world/olist/real_olist_infeasible.json`
- **Raw files:** `data/raw/olist_brazilian_ecommerce/` (git-ignored; not
  distributed in this repository). Hashes and acquisition details:
  [`reports/real-world-data/OLIST_RAW_DATA_MANIFEST.md`](reports/real-world-data/OLIST_RAW_DATA_MANIFEST.md)
  and [`olist_raw_data_manifest.json`](reports/real-world-data/olist_raw_data_manifest.json).

**Modifications made by LogiMind:** cleaned and filtered to delivered
single-seller 2017 orders; excluded multi-seller orders under Policy A; mapped
sellers to explicitly labeled fulfillment-node proxies (sellers are marketplace
merchants, not Olist warehouses); derived per-order quantities from item rows
and summed item `freight_value` for single-seller orders; added derived or
simulated alternative routes, inventory, capacity, and costs for scenarios
B/C/D; created a controlled infeasible scenario; removed customer identifiers
and location details from canonical files; recorded provenance metadata. These
modifications were made by LogiMind and do not imply endorsement by Olist or
Kaggle.

**License obligations for downstream use:** Olist-derived files remain under
CC BY-NC-SA 4.0. They may be used only for non-commercial purposes unless
separate permission is obtained, must retain attribution and license notices,
must indicate modifications, and any derivative work distributing adapted
material must be shared under the same CC BY-NC-SA 4.0 license. This is a
summary, not legal advice; consult the license text and obtain legal review
before any commercial use.

---

## 3. Repository-authored synthetic data

All files under `data/samples/` and `data/legacy/benchmark_data.json` are
synthetic data created by this repository's scripts or contributors. They are
not derived from the third-party datasets above and are covered by the
repository's [MIT License](LICENSE). They must be labeled as synthetic in
reports and demonstrations.
