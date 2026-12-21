# Olist Raw Data Manifest

- **Dataset:** Brazilian E-Commerce Public Dataset by Olist
- **Original source:** https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce
- **Public mirror used:** https://huggingface.co/datasets/aviahYadler/Olist_Ecommerce_Dataset
- **License:** CC BY-NC-SA 4.0 (Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International)
- **Attribution:** Brazilian E-Commerce Public Dataset by Olist (Kaggle: olistbr/brazilian-ecommerce), CC BY-NC-SA 4.0. Acquired via the Hugging Face mirror aviahYadler/Olist_Ecommerce_Dataset; file hashes recorded in manifest.
- **Downloaded at:** 2026-12-22
- **Raw data period:** 2016-09-04 21:15:19/2018-10-17 17:30:18 (raw purchase timestamps, delivered and other statuses)
- **Selected subset period:** 2017-01-17 16:59:30/2017-06-12 17:53:24

## Files acquired locally

| File | Size (bytes) | SHA-256 |
| :--- | ---: | :--- |
| `olist_orders_dataset.csv` | 17654914 | `8df58ef3d2d7e9944010f7beecd9b75367f5588ec6e3c91cec19ae3345ef9ecf` |
| `olist_order_items_dataset.csv` | 15438671 | `0bc4d068c4fe38cbb01bd90e8746e3c613fe7b4baef75fab7b0e329701c3e279` |
| `olist_products_dataset.csv` | 2379446 | `3e6569628a17fbc75fd206ee357b59e20364b9afa90f5b6cd5b4d624c58aa9cc` |
| `olist_sellers_dataset.csv` | 174703 | `1f643d2b950373b85735e7794b20986f528d7a000432e7c6f9bcbb44d0846a0e` |
| `olist_customers_dataset.csv` | 9033957 | `983a422239e1712ded753b3bf9ecf47dc73f144d306029dcfa99e70a226883d2` |
| `product_category_name_translation.csv` | 2613 | `a81f0d1f27b27e7293f761bc79e3ce8f348ee39c4b3ed3e49bde38f478586278` |

## Acquisition note

Direct Kaggle download required login/browser limits in this environment; acquired from the public Hugging Face mirror aviahYadler/Olist_Ecommerce_Dataset. Row counts match the documented Olist tables (orders 99,441; items 112,650; products 32,951; sellers 3,095; customers 99,441; category translations 71). SHA-256 hashes are recorded for the mirror copies; independent verification against Kaggle was not possible without authenticated access.

## Known limitations

- No warehouse/facility inventory snapshots or warehouse order capacity.
- Multi-seller orders exist (1,278) and are excluded from the Policy A allocation subset because Policy A forbids split allocation.
- Freight_value is an item-level observed BRL charge; whole-order freight is summed only for single-seller orders.
- Customer/seller city and zip are not exported; only coarse customer/seller state codes are used for derived route-cost modeling.
- Product weight/dimensions have 2 missing product rows in the raw file; selected orders with missing weight are counted and handled explicitly.

## Manual download procedure

If mirror access is unavailable: sign in to Kaggle legitimately, open https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce, download the archive, extract the original CSV files into data/raw/olist_brazilian_ecommerce/, verify hashes against this manifest if the original files are used, and rerun `python -m logimind.data.real_world.olist_pipeline`.
