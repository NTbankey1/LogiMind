# Raw Data Manifest — UCI Online Retail

- **Dataset:** UCI Online Retail
- **Publisher / creator:** Daqing Chen (University of East London / London South Bank University)
- **Source URL:** https://archive.ics.uci.edu/dataset/352/online+retail
- **Direct file URL:** https://archive.ics.uci.edu/static/public/352/online+retail.zip
- **DOI:** 10.24432/C5BW33
- **License:** CC BY 4.0 (Creative Commons Attribution 4.0 International)
- **Attribution:** Chen, D. (2015). Online Retail [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C5BW33.
- **Downloaded at:** 2026-12-22
- **Data period (raw):** 2010-12-01/2011-12-09 (observed invoice timestamps in raw workbook)
- **Raw archive filename:** `online+retail.zip`
- **Workbook filename:** `Online Retail.xlsx`
- **Expected raw ZIP SHA-256:** `f5385cbb54bbebf7196389109c6b0621faab0c304e3702548165e71c84aede8b`
- **Expected workbook SHA-256:** `43465a06f2ccf7c8b5bd2892bc7defb52f97487934fe93b16ae4c3936424676d`

## Files acquired locally

| File | Size (bytes) | SHA-256 (verified) |
| :--- | ---: | :--- |
| `online+retail.zip` | 23715478 | `f5385cbb54bbebf7196389109c6b0621faab0c304e3702548165e71c84aede8b` |
| `Online Retail.xlsx` | 23715344 | `43465a06f2ccf7c8b5bd2892bc7defb52f97487934fe93b16ae4c3936424676d` |

## Attribution

Chen, D. (2015). Online Retail [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C5BW33.

Raw files remain under `data/raw/` (git-ignored) and are not committed. Canonical datasets under `data/real_world/` include attribution metadata and are redistributed under the same CC BY 4.0 license.

## Known limitations

- No warehouse/seller identifiers, facility locations, inventory snapshots, warehouse capacity, shipping/freight costs, package weight/dimensions, or delivery deadlines.
- Transactions contain cancellation invoices (C-prefixed), negative quantities, zero/negative prices, missing CustomerID/Description values, and non-product stock codes (POST, DOT, M, etc.).
- CustomerID is not exported or included in any generated canonical dataset.
