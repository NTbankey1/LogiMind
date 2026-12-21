# Model Realism Assessment — Policy A vs Real Logistics

Date: 2026-12-22  
Policy A was **not changed** by this assessment.

## 1. Current model under review

Policy A requires:
1. Each order is assigned to exactly one warehouse (no split shipment).
2. Every order must be completely fulfilled.
3. Inventory is tracked per SKU per warehouse and consumed at the batch start.
4. Capacity is measured in **number of orders**.
5. Objective: minimize total whole-order shipping cost `sum(c_ij x_ij)`, with an
   omitted route treated as unavailable.

The validated model is an exact MILP / deterministic greedy solver over this
schema; independent verification checks all invariants. This assessment asks
whether the **real-world data available to us** supports these assumptions, not
whether the solver is implemented correctly.

## 2. Findings against UCI Online Retail

### 2.1 Is there a warehouse?
- **No observed warehouse exists.** UCI Online Retail describes a single UK-based
  and registered non-store online retailer. It has no facility ID, dispatch site,
  warehouse address, or fulfillment-center capacity.
- Scenario A therefore uses a single *structural* origin placeholder and states
  this as an assumption; Scenario B/C/D use virtual facilities and label them as
  derived/simulated, not real facilities.

### 2.2 Can a seller be treated as a warehouse?
- In **UCI Online Retail**, there is no seller table at all; the retailer sells
  its own catalog. No seller-to-warehouse mapping exists.
- In **Olist** (researched, not acquired), sellers are marketplace merchants, not
  Olist warehouses or logistics partners. One order can contain items fulfilled by
  distinct sellers. Treating each seller as a warehouse would:
  1. contradict the source semantics,
  2. create split-shipment orders that Policy A forbids,
  3. ignore that sellers may share inventory/fulfillment partners,
  4. lack per-seller inventory and order-count capacity.
- Conclusion: sellers must **not** automatically be interpreted as warehouses.

### 2.3 Can a seller/warehouse fulfill multiple orders?
- The source is transactional, with the same retailer fulfilling many invoices
  over time, so a single supplier clearly serves many orders.
- However, the source does not reveal stock availability at each dispatch time or
  how many orders a facility can pack per batch. Multi-order service is plausible,
  but the *limit* (capacity and static inventory) is unobserved.

### 2.4 Are freight values comparable across orders?
- UCI Online Retail has **no freight value at all**; `UnitPrice` is merchandise
  price, not shipping cost. Using `UnitPrice` as freight would be incorrect.
- Olist has `freight_value` per order item. That value is item-level freight
  assigned to a seller, not a precomputed cost of shipping a whole
  multi-item/multi-SKU order from a LogiMind warehouse. Aggregating item freight
  to an order is possible only if every item maps to the same seller/facility;
  otherwise a complete order-to-warehouse cost matrix does not exist.
- Scenario B/C/D shipping costs in this study are explicitly derived/simulated
  formulas in GBP, not observed carrier rates. No percentage saving from these
  scenarios is evidence of real freight savings.

### 2.5 Are order destinations available?
- UCI Online Retail provides only customer `Country`, not city, postal code,
  coordinates, or a warehouse origin. In the selected November 2011 subset, the
  observed destination country is overwhelmingly the United Kingdom (and no
  warehouse coordinates exist), so distance-based cost or route restriction cannot
  be reconstructed honestly.
- Olist has customer/seller zip codes and geolocation, but still no warehouse
  locations and no facility-level cost matrix.

### 2.6 Do product quantity and package weight matter?
- UCI Online Retail gives **quantity** and **unit price**, but **no weight or
  dimensions**. An order with 50 small items and an order with 1 bulky item both
  consume 1 unit of Policy A order-count capacity. In real operations, parcel
  weight/volume, packaging, handling, and truck/container volume often matter.
- Olist provides product weight and dimensions, making it better suited to a
  future volume/weight-capacity model, but that model is outside current Policy A.

### 2.7 Should warehouse capacity use units, weight, volume, or workload?
- Current Policy A uses **order count**. This is simple and exact for the model,
  but operationally incomplete: a warehouse may be able to pack 100 small orders
  but only 10 large pallet orders. Real WMS constraints often involve:
  worker-hours/labor minutes, pick/pack stations, storage volume, dock slots,
  outbound truck cube/weight, and cut-off times.
- Order-count capacity is a reasonable *toy/decision-support abstraction* for
  uniform small parcels, but not a validated production capacity model.

### 2.8 Is inventory available at allocation time?
- UCI Online Retail is a historical sales log, not a stock snapshot. There is no
  opening inventory, reservation, backorder, inbound replenishment, or stockout
  flag. Scenario inventory values are derived/simulated, not observed.
- Olist similarly lacks warehouse inventory snapshots. Real allocation requires an
  inventory snapshot timestamp, reserved/available split, safety stock, and
  replenishment/lead-time policy.
- The current model assumes static stock at batch start and no replenishment within
  the run; this is a modeling assumption, not verified against these datasets.

### 2.9 Do delivery deadlines and service levels matter?
- Neither UCI Online Retail (InvoiceDate only, no promised delivery date) nor a
  Policy A schema field for deadlines/service levels exists. Olist has order
  timestamps and estimated/actual delivery dates, which could support a future
  on-time service model.
- Current Policy A is pure cost minimization over complete assignment; it ignores
  delivery lead time, cut-off windows, carrier SLAs, tardiness penalties, and
  customer service tier.

### 2.10 Other real-world gaps found
- Cancellations and returns: UCI has cancellation invoices and negative
  quantities; they were excluded during cleaning rather than modeled as reverse
  logistics.
- Multi-SKU orders: 157 line items across 112 orders in the selected subset
  (orders have 1–3 SKUs); non-split behavior is tested, but real orders can have
  many lines and partial supplier availability.
- Costs are single-period and deterministic; no fuel surcharge, zone pricing,
  carrier selection, minimum charge, or economies of scale.
- Personal data: CustomerID exists in raw data; it is excluded from outputs, but a
  production system needs privacy governance and access controls.

## 3. Verdict: does the current model fit the acquired data?

| Question | Assessment |
| :--- | :--- |
| Does UCI Online Retail directly validate Policy A multi-warehouse allocation? | **No.** It has no warehouses, inventory, capacity, freight, or destination coordinates. |
| Can it validate order/SKU/quantity transformation and solver behavior end-to-end? | **Yes**, when missing fields are explicitly labeled derived/simulated/assumed. |
| Does Policy A still enforce its own invariants on real-derived inputs? | **Yes**, with independent verification passing on complete MILP solutions. |
| Does the data support claims of real-world cost savings? | **No.** All multi-warehouse costs are derived or simulated proxies. |
| Does Olist solve the gap? | **Partially** (order items, freight, parties), but sellers ≠ warehouses, multi-seller orders conflict with no-split Policy A, and inventory/capacity are still absent; license is CC BY-NC-SA. |
| Does M5 solve the gap? | **No.** It is a demand forecasting dataset with no fulfillment entities. |

## 4. Recommended future model (separate, not applied automatically)

Before real business deployment, evaluate a separate extended model (e.g.,
Policy C candidate) with explicit approval and new ADR:
1. **Facility graph**: observed warehouses/fulfillment centers with coordinates,
   operating calendars, and carrier lanes; sellers explicitly mapped to facilities
   only when contractually true.
2. **Capacity vector**: labor minutes, pick/pack stations, storage volume, and/or
   outbound parcel volume/weight in addition to order count, with per-period limits.
3. **Time-phased inventory**: opening stock snapshot, reservations, safety stock,
   inbound replenishment, lead times, and stockout/backorder handling.
4. **Split vs non-split trade-off**: optional split-shipment variables with
   explicit split penalties and customer SLAs, evidenced by real cost data.
5. **Freight model**: carrier tariffs by zone/weight/volume/service level, fuel
   surcharges, minimum charges, and actual invoice reconciliation.
6. **Service levels**: promised delivery windows, cut-off times, tardiness/service
   penalties, and prioritization.
7. **Returns/cancellations**: reverse logistics and restocking costs.
8. **Operational validation**: compare recommendations to a real dispatch history
   on a held-out period, with privacy/anonymization, audit logs, and business
   sign-off.

Until such a model and real facility/inventory/freight data exist, LogiMind should
be described as a **Policy A decision-support prototype validated on canonical
synthetic fixtures and real-derived order data with simulated logistics fields**,
not as a production-validated real-world cost-saving system.
