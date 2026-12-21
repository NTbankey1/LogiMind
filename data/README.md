# Data Directory: `data/`

Curated datasets, canonical Policy A fixtures, and the machine-readable schema
for LogiMind, overseen by **TV2 (Data & Test Dataset)**. The authoritative field
definitions are in [`docs/data-dictionary.md`](../docs/data-dictionary.md);
Policy A is described in [`docs/mathematical-model.md`](../docs/mathematical-model.md).

## Data sources at a glance

The authoritative source register is [`docs/data-sources.md`](../docs/data-sources.md)
(URLs, licenses, hashes, privacy notes, observed vs derived/simulated/assumed).
Mandatory usage rules are in [`docs/data-usage-policy.md`](../docs/data-usage-policy.md)
and third-party license/attribution notices are in
[`THIRD_PARTY_DATA_NOTICES.md`](../THIRD_PARTY_DATA_NOTICES.md).

| Data | Source note | License |
| :--- | :--- | :--- |
| `samples/*.json` | Synthetic, repository-authored/generated fixtures — **not real company data** | Repository MIT |
| `legacy/benchmark_data.json` | Synthetic legacy demo, **not Policy A** | Repository MIT |
| `real_world/real_online_retail_*.json` | UCI Online Retail (dataset 352, DOI `10.24432/C5BW33`), raw local at `data/raw/uci_online_retail/` | CC BY 4.0 |
| `real_world/olist/real_olist_*.json` | Olist Brazilian E-Commerce, acquired via Hugging Face mirror `aviahYadler/Olist_Ecommerce_Dataset`, raw local at `data/raw/olist_brazilian_ecommerce/` | CC BY-NC-SA 4.0 |

## Directory structure

```text
data/
├── README.md
├── legacy/
│   └── benchmark_data.json     # Legacy prototype input (not Policy A)
├── samples/                    # Ten canonical Policy A fixtures
│   ├── sample_small.json
│   ├── sample_medium.json
│   ├── sample_large.json
│   ├── sample_infeasible.json
│   ├── edge_tight_capacity.json
│   ├── edge_tight_inventory.json
│   ├── edge_equal_costs.json
│   ├── edge_zero_stock.json
│   ├── edge_unavailable_route.json
│   └── edge_infeasible_stock.json
├── real_world/                 # Real-derived scenario datasets (separate from fixed samples/)
│   ├── real_online_retail_observed.json
│   ├── real_online_retail_derived.json
│   ├── real_online_retail_simulated.json
│   ├── real_online_retail_infeasible.json
│   ├── olist/                  # Olist-derived canonical datasets (CC BY-NC-SA 4.0)
│   └── README.md
└── schema/
    └── dataset.schema.json     # JSON Schema Draft 2020-12
```

`data/raw/` and `data/processed/` are local scratch areas and are ignored by Git
(see `.gitignore`). They may be created locally but are never committed.
When the backend starts it seeds all 10 synthetic fixtures from `data/samples/`
and all 8 real-world-derived canonical datasets from `data/real_world/` and
`data/real_world/olist/`, so both data groups are runnable through the API and UI
without requiring raw downloads.

`data/legacy/` is deliberately separate from `data/samples/`: every file in
`samples/` must validate against the canonical Policy A schema, and the legacy
prototype fixture does not.

`data/real_world/` holds canonical Policy A datasets derived from UCI Online
Retail (CC BY 4.0) with explicit provenance metadata. They are kept separate from
`data/samples/` so the ten curated regression fixtures stay unchanged; see
[`real_world/README.md`](real_world/README.md) and
[`reports/real-world-data/`](../reports/real-world-data/) for methodology,
licensing, and limitations.

## Dataset catalogue

| File | Dimensions (warehouses / orders / SKUs) | Expected status | Purpose |
| :--- | :--- | :--- | :--- |
| `samples/sample_small.json` | 2 / 3 / 2 | `FEASIBLE` | Hand-reviewable baseline; demonstrates the contract. |
| `samples/sample_medium.json` | 4 / 20 / 5 | `FEASIBLE` | Generated benchmark with seed `20261111`. |
| `samples/sample_large.json` | 8 / 60 / 10 | `FEASIBLE` | Generated benchmark with seed `20261112`. |
| `samples/sample_infeasible.json` | 2 / 3 / 1 | `INFEASIBLE` | Total capacity is 2 for 3 orders. |
| `samples/edge_tight_capacity.json` | 2 / 3 / 1 | `FEASIBLE` | Total capacity equals order count exactly. |
| `samples/edge_tight_inventory.json` | 2 / 2 / 2 | `FEASIBLE` | SKU-A demand exactly equals available stock. |
| `samples/edge_equal_costs.json` | 2 / 2 / 1 | `FEASIBLE` | Equal shipping costs create multiple optima. |
| `samples/edge_zero_stock.json` | 2 / 2 / 2 | `FEASIBLE` | A warehouse has explicit zero stock; another serves the order. |
| `samples/edge_unavailable_route.json` | 2 / 2 / 1 | `FEASIBLE` | One order–warehouse route is omitted from `shipping_costs`. |
| `samples/edge_infeasible_stock.json` | 2 / 1 / 1 | `INFEASIBLE` | Order demand (50) exceeds every warehouse's stock (10). |
| `legacy/benchmark_data.json` | 3 warehouses / 2 orders | Legacy | Input for `scripts/validate_orders.py`; **not** Policy A. See [Appendix A](../docs/data-dictionary.md#appendix-a-legacy-prototype-dataset-specification). |
| `real_world/real_online_retail_*.json` | 112 orders (4 scenarios) | Policy A | UCI Online Retail-derived scenarios; see [data-sources.md](../docs/data-sources.md#3-uci-online-retail-uci_online_retail). |
| `real_world/olist/real_olist_*.json` | 120 orders (4 scenarios) | Policy A | Olist-derived scenarios; see [data-sources.md](../docs/data-sources.md#4-olist-brazilian-e-commerce-olist_brazilian_ecommerce). |

`INFEASIBLE` means mathematically infeasible under Policy A, not structurally
invalid. All ten files in `samples/` pass schema and semantic validation. The
legacy fixture is intentionally outside that directory and must not be used as
solver or API input.

## Validate fixtures

From the repository root:

```bash
pip install jsonschema        # required by the validator

python scripts/validate_dataset.py data/samples/
```

Expected: ten `[PASS]` lines, `10 datasets validated.`, `0 validation errors.`,
and exit code `0`.

## Check feasibility

```bash
python scripts/check_feasibility.py data/samples/sample_small.json
python scripts/check_feasibility.py data/samples/sample_infeasible.json
python scripts/check_feasibility.py data/samples/edge_infeasible_stock.json
python scripts/check_feasibility.py data/samples/edge_tight_capacity.json --json
```

`check_feasibility.py` is an exhaustive small-instance oracle. It can return
`UNKNOWN` when its search-state limit is reached; that must never be reported as
infeasibility. Medium and large optimization is TV3's responsibility.

### Verified allocation for `sample_small.json`

The oracle finds the following complete allocation:

| Order | Warehouse |
| :--- | :--- |
| `ORD-001` | `WH-01` |
| `ORD-002` | `WH-01` |
| `ORD-003` | `WH-02` |

Total shipping cost: `12.0`. This is a verified feasible allocation, not a proof
of optimality; optimality certification is TV3's responsibility.

## Generate a reproducible benchmark

```bash
python scripts/generate_dataset.py \
  --warehouses 4 --orders 20 --skus 5 --seed 20261111 \
  --output data/samples/generated.json
```

The generator uses only the Python standard library plus the local validator. It
constructs stock and capacity from a known complete assignment, so generated
datasets are feasible by construction. The same arguments and seed produce
byte-identical JSON on the same Python version. Remove temporary generated files
after local experiments unless they are intended to become reviewed fixtures.

The committed `sample_medium.json` and `sample_large.json` are reproducible
byte-for-byte from seeds `20261111` (4 / 20 / 5) and `20261112` (8 / 60 / 10) when
the same `--dataset-id`, `--name`, and `--description` strings are passed.

## Legacy prototype

```bash
python scripts/validate_orders.py
```

The script resolves `data/legacy/benchmark_data.json` relative to the repository
and prints a Vietnamese allocation log. It is a nearest-warehouse demonstration,
not Policy A.

## Tracking rules

- Commit only curated, reproducible fixtures under `data/samples/`; they must
  validate against the canonical schema.
- Keep genuinely legacy or non-Policy-A inputs under `data/legacy/` and document
  them as such.
- Put machine-readable schemas under `data/schema/`.
- Keep large/generated datasets in `data/raw/` or `data/processed/` locally.
- Never commit SQLite databases (`*.db`, `*.sqlite`, `*.sqlite3`), secrets, or
  extracted customer data.
- Record provenance (generator, seed, or source) in each fixture or in this
  README when adding a new dataset.
- Add edge cases deliberately; do not label a fixture feasible or infeasible
  without verification.
- Add every new canonical fixture to the catalogue above and to the expected
  status table in `tests/test_datasets.py`.
