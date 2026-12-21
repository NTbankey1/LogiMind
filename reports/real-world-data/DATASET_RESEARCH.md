# Dataset Research — Real-World Logistics / E-Commerce Sources

Research date: 2026-12-22  
Scope: public datasets considered for validating LogiMind Policy A multi-warehouse
order allocation. Research was performed through browser inspection of official
source pages; no credentials, tokens, or cookies were requested, read, or printed.

## 1. Candidate comparison

| Criterion | A. Brazilian E-Commerce Public Dataset by Olist | B. UCI Online Retail | C. M5 Forecasting — Accuracy | Additional: UCI Online Retail II | Additional: Mendeley Warehouse Distribution System Dataset |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Original source | Kaggle, `olistbr/brazilian-ecommerce` — https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce | UCI Machine Learning Repository — https://archive.ics.uci.edu/dataset/352/online+retail (DOI 10.24432/C5BW33) | Kaggle competition — https://www.kaggle.com/competitions/m5-forecasting-accuracy | UCI Machine Learning Repository — https://archive.ics.uci.edu/dataset/502/online+retail+ii (DOI 10.24432/C5CG6D) | Mendeley Data — https://data.mendeley.com/datasets/z3xfgnnfmk/1 (DOI 10.17632/z3xfgnnfmk.1) |
| License | CC BY-NC-SA 4.0 (page license link; non-commercial, share-alike) | **CC BY 4.0** (verified on dataset page) | Kaggle competition rules; page showed no open CC license and access is competition/login based | **CC BY 4.0** (verified on dataset page) | **CC BY 4.0** (verified on dataset page) |
| Data period | 2016–2018 (page: 100k orders from 2016 to 2018) | 2010-12-01 to 2011-12-09 (verified from raw InvoiceDate values) | Daily sales history for US Walmart stores/states, 2011–2016 per competition description | 2009-12-01 to 2011-12-09 (page) | January–June 2023 (page) |
| Data volume | Page describes ~100k orders across multiple CSV tables (orders, items, products, sellers, customers, geolocation, payments, reviews, category translation) | Verified raw workbook: **541,909 rows**, 8 columns; 25,900 unique raw invoices; 19,773 clean non-cancellation invoices and 3,900 clean product codes after filtering | Large hierarchical daily store–item sales time series (not row-verified here) | 1,067,371 rows, 8 columns (page), same schema as Online Retail | Survey/manifest-based warehouse distribution records; exact row count not verified |
| Order information | Yes: order status, timestamps, order items, payments, freight value | Yes: InvoiceNo (transaction/order identifier), InvoiceDate, Quantity, UnitPrice; cancellations prefixed `C` | No customer orders; aggregated store–item daily sales demand | Yes: same invoice/product/quantity/date/price structure as Online Retail | Shipping/distribution process records; not canonical customer order allocation |
| SKU information | Yes: product_id, category, weight, dimensions, photos; order_items link products | Yes: StockCode, Description, quantity, unit price; includes non-product codes (POST, DOT, etc.) | Yes: item_id/product hierarchy and department/category | Yes: same as Online Retail | Item data reported, but no verified SKU-level order allocation schema |
| Warehouse information | **No warehouse table.** Sellers have locations, but sellers are marketplace merchants, not observed warehouses; page explicitly warns items may be fulfilled by distinct sellers | **No warehouse or location of dispatch**; one UK-based online retailer implied by description | **Stores are retail stores**, not fulfillment warehouses; no warehouse inventory/capacity | **No warehouse/seller facility table** | Yes, existing warehouses/sorting facilities described, but as operational survey context, not order-SKU fulfillment |
| Inventory snapshots | **No** | **No** | **No inventory snapshot**; only unit sales and calendar/price/promotion data | **No** | Not a per-SKU inventory snapshot suitable for Policy A; not verified |
| Warehouse capacity | **No** | **No** | Store-level sales, not warehouse order capacity | **No** | Sorting/packing quantities and storage distribution time variables, not order-count capacity |
| Shipping cost | Yes: `freight_value` on order items; magnitude and meaning must be audited per item/order; not a warehouse-to-order matrix | **No shipping/freight cost**; only merchandise `UnitPrice` in GBP | **No shipping cost** | **No shipping cost** | No verified order-to-warehouse shipping-cost matrix |
| Location information | Customer city/state/zip and seller city/state/zip, plus geolocation lat/lng table | Customer `Country` only; no coordinates or warehouse location | Store state/city; no customer delivery address | Customer `Country` only | Facility/survey context; not verified delivery destination coordinates |
| Suitability | **Medium** for external validation if acquired: richest order-item/freight/party data, but sellers ≠ warehouses, multiple sellers may fulfill one order, freight is item-level, no inventory/capacity; license is non-commercial/share-alike | **Medium-Low** for Policy A directly; **High** for accessible observed order/SKU demand with explicit derived/simulated completion: public CC BY 4.0, official direct download, observed invoice/SKU/quantity data; lacks warehouse, inventory, capacity, freight | **Low** for allocation: forecasting series with no orders, fulfillment facilities, inventory snapshots, capacity, or shipping cost | **Medium-Low**: same strengths and gaps as Online Retail, larger file (43.5 MB xlsx) requiring more processing; not selected to keep transformation small and reproducible | **Low**: distribution/cross-docking survey dataset with warehouses, but not an order-to-warehouse multi-SKU allocation dataset; not verified for Policy A fields |
| Limitations | Requires Kaggle access/login for practical download; CC BY-NC-SA restricts commercial use; seller must not be silently treated as warehouse; multi-seller orders violate one-warehouse-per-order unless filtered/aggregated; no observed warehouse inventory or capacity; freight value is merchandise item freight, not a complete order shipping-cost matrix | No warehouse, inventory, capacity, freight, destination, weight, deadline, or returns status; all facility/cost/inventory fields must be labeled derived/simulated/assumed | Not an order fulfillment dataset; no inventory/capacity/shipping/order identifiers; competition rules not suitable for unrestricted redistribution | Same field gaps as Online Retail; heavier workbook; not needed once Online Retail acquired | Not a match for Policy A decision variables; fields are operational survey measurements |

## 2. Access attempts and acquisition decision

### Selected: UCI Online Retail
- Official page and CC BY 4.0 license were inspected in Browser MCP.
- Official archive downloaded through Browser MCP from
  `https://archive.ics.uci.edu/static/public/352/online+retail.zip` to
  `data/raw/uci_online_retail/online+retail.zip` (23,159 KB approx., SHA-256
  recorded in `RAW_DATA_MANIFEST.md`), then extracted locally to
  `Online Retail.xlsx` (SHA-256 verified by the pipeline).
- Why selected:
  1. Officially downloadable without authentication.
  2. Clear CC BY 4.0 license allowing adaptation/redistribution with attribution.
  3. Real observed transaction data with order/invoice IDs, SKU codes,
     descriptions, quantities, timestamps, unit prices, and customer country.
  4. Small enough for deterministic, fully reproducible local transformation and
     tests without heavy dependencies (XLSX parsed with standard library).
  5. Its missing logistics fields are explicit and become a rigorous test of
     provenance labeling: we can construct canonical scenarios only with clearly
     labeled derived/simulated completion.

### Olist — acquired subsequently via public mirror (2026-12-22 follow-up)
- Kaggle page inspected: ~100k orders, 2016–2018, license CC BY-NC-SA 4.0,
  multi-seller order warning.
- Direct Kaggle dataset API download hit the Browser MCP 25 MiB cap and the
  browser session was logged out; no authentication bypass was attempted.
- On 2026-12-22, six original CSV tables (orders, order_items, products, sellers,
  customers, category translation) were acquired from the public Hugging Face
  mirror `aviahYadler/Olist_Ecommerce_Dataset` (no authentication required),
  stored locally under `data/raw/olist_brazilian_ecommerce/` (git-ignored), and
  SHA-256 hashed. Row counts match the documented original Olist tables (orders
  99,441; items 112,650; products 32,951; sellers 3,095; customers 99,441;
  category translations 71); independent hash comparison against Kaggle was not
  possible without authenticated access, and this limitation is recorded in
  `OLIST_RAW_DATA_MANIFEST.md`.
- Olist is processed with sellers explicitly treated as fulfillment-node proxies
  (not warehouses); 1,278 multi-seller orders (1.3%) are excluded from the
  Policy A subset; item-level `freight_value` is summed only for single-seller
  orders; inventory/capacity remain unobserved and are explicitly derived or
  simulated. See `OLIST_FINAL_REPORT.md`, `OLIST_DATA_QUALITY_REPORT.md`, and
  `data/real_world/olist/`.
- Manual official Kaggle procedure remains: sign in normally, download from
  https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce, place files under
  `data/raw/olist_brazilian_ecommerce/`, and verify/record hashes without ever
  committing credentials.

### M5 Forecasting — not acquired
- Page inspected: Walmart daily unit sales forecasting competition, three US
  states, item/store/calendar/price/promotion data, RMSSE evaluation.
- It is a demand forecasting dataset, not an order fulfillment dataset; no order,
  warehouse, inventory snapshot, capacity, or shipping cost suitable for Policy A.
- If used in future work, it belongs in a separate demand-forecasting/planning
  model, not Policy A validation.

### Additional search
- Browser search identified warehouse/supply-chain dataset lists and the Mendeley
  Warehouse Distribution System Dataset. The Mendeley page was inspected and its
  scope (cross-docking/sorting survey variables, CC BY 4.0) does not supply
  Policy A order–warehouse cost/inventory/capacity matrices.
- No officially documented Vietnamese multi-warehouse order allocation dataset
  with a clear open license and the required fields was identified in this search;
  this is a search limitation, not evidence that none exists.

## 3. Critical distinctions

- **Olist**: sellers are not automatically warehouses. The dataset distinguishes
  marketplace sellers from Olist's logistics partners; an order may contain items
  fulfilled by distinct sellers. Only after an explicit assumption could sellers be
  modeled as fulfillment nodes, and Policy A's one-warehouse-per-order rule would
  require handling multi-seller orders.
- **UCI Online Retail**: not a warehouse allocation dataset. It is a single
  UK-based online retailer's invoice-level transaction log. Any multi-warehouse
  structure, inventory snapshot, order-count capacity, or shipping-cost matrix is
  not observed and must be labeled derived/simulated/assumed.
- **M5**: not an order fulfillment dataset. Store-level sales history and calendar
  features cannot supply Policy A allocation inputs.

## 4. Selection outcome

**UCI Online Retail (CC BY 4.0)** and **Olist (CC BY-NC-SA 4.0, via public
mirror)** were acquired and used for this validation. Observed fields are
preserved honestly; missing logistics fields are separated into Scenario A
structural completion, Scenario B deterministic derivations, Scenario C seeded
operational simulation, and Scenario D controlled infeasibility. Olist adds
observed single-seller freight, seller/customer states, product weight/dimensions
and delivery timestamps, while sellers remain fulfillment-node proxies rather
than observed warehouses.
