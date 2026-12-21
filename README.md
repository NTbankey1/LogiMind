# LogiMind

LogiMind là dự án học thuật xây dựng hệ thống hỗ trợ ra quyết định cho **bài toán phân bổ đơn hàng giữa nhiều kho** (Multi-Warehouse Order Allocation Problem — MWOAP). Hệ thống nhận danh sách đơn hàng, tồn kho theo từng SKU, năng lực xử lý của từng kho và chi phí vận chuyển, sau đó tìm phương án gán mỗi đơn hàng cho đúng một kho với tổng chi phí vận chuyển nhỏ nhất.

Dự án đã có implementation cho toàn bộ chuỗi xử lý: bộ dữ liệu Policy A (TV2), solver Baseline và MILP (TV3), backend FastAPI với SQLite persistence (TV5) và frontend React + Vite (TV4). Bộ test tự động hiện có **182 Python test** (dataset, solver, backend API, database, end-to-end, real-world data), **13 Vitest component/unit test** cho frontend TypeScript, **11 Playwright browser E2E test** và kết quả benchmark Baseline/MILP (gồm benchmark quy mô lớn 300 đơn) được lưu trong [`reports/optimization/`](reports/optimization/). Báo cáo audit nằm trong [`reports/audit/`](reports/audit/). Các giới hạn còn lại (xác thực/rate limit, đóng gói validator, browser khác Chromium, sign-off) được ghi ở mục 16.

> **Chính sách phân bổ hiện hành: Policy A — Strict Non-Split Allocation.**
>
> Mỗi đơn hàng được giao đầy đủ từ đúng một kho. Không cho phép chia đơn (split shipment), không cho phép đơn chưa được phân bổ, không có penalty cho chia đơn hoặc đơn chưa phân bổ. Quyết định được ghi tại [ADR-004](docs/decisions/0004-allocation-policy-a.md).

---

## Mục lục

1. [Giới thiệu dự án](#1-giới-thiệu-dự-án)
2. [Tổng quan nghiệp vụ](#2-tổng-quan-nghiệp-vụ)
3. [Mục tiêu và phạm vi](#3-mục-tiêu-và-phạm-vi)
4. [Tính năng chính](#4-tính-năng-chính)
5. [Kiến trúc hệ thống](#5-kiến-trúc-hệ-thống)
6. [Nguyên lý hoạt động](#6-nguyên-lý-hoạt-động)
7. [Mô hình tối ưu hóa](#7-mô-hình-tối-ưu-hóa)
8. [Công nghệ sử dụng](#8-công-nghệ-sử-dụng)
9. [Cấu trúc thư mục](#9-cấu-trúc-thư-mục)
10. [Yêu cầu hệ thống](#10-yêu-cầu-hệ-thống)
11. [Cài đặt và cấu hình](#11-cài-đặt-và-cấu-hình)
12. [Chạy dự án](#12-chạy-dự-án)
13. [Kiểm thử](#13-kiểm-thử)
14. [Kết quả và đánh giá](#14-kết-quả-và-đánh-giá)
15. [Thành viên và phân công](#15-thành-viên-và-phân-công)
16. [Trạng thái phát triển và Roadmap](#16-trạng-thái-phát-triển-và-roadmap)
17. [Đóng góp](#17-đóng-góp)
18. [Tài liệu tham khảo](#18-tài-liệu-tham-khảo)
19. [Giấy phép](#19-giấy-phép)

---

## 1. Giới thiệu dự án

### 1.1. Bối cảnh

Các doanh nghiệp thương mại điện tử thường vận hành nhiều kho fulfillment để rút ngắn khoảng cách giao hàng. Tuy nhiên, khi có nhiều kho, việc chọn kho cho từng đơn không còn đơn giản:

- Một đơn có nhiều SKU có thể không đủ hàng tại kho gần nhất.
- Kho gần nhất có thể hết năng lực xử lý dù vẫn còn hàng.
- Chi phí vận chuyển khác nhau giữa các cặp đơn hàng — kho.
- Chọn kho rẻ nhất cho từng đơn một cách độc lập có thể làm cạn tồn kho hoặc công suất, khiến các đơn sau phải dùng kho đắt hơn.

LogiMind giải quyết bài toán này bằng cách xét đồng thời toàn bộ đơn hàng, tồn kho theo SKU và năng lực xử lý theo số đơn của từng kho.

### 1.2. Mục tiêu

- Mô hình hóa bài toán phân bổ đơn hàng nhiều kho dưới dạng bài toán tối ưu.
- Cung cấp bộ dữ liệu chuẩn, có thể tái lập, phục vụ kiểm thử và so sánh thuật toán.
- So sánh một heuristic baseline với nghiệm tối ưu MILP trên cùng dữ liệu.
- Cung cấp nền tảng cho API, cơ sở dữ liệu và giao diện quản trị trong các giai đoạn tiếp theo.

### 1.3. Chính sách phân bổ hiện hành

Theo **Policy A**:

1. Mỗi đơn hàng phải được giao đầy đủ.
2. Mỗi đơn hàng chỉ được gán cho đúng một kho.
3. Không cho phép split shipment.
4. Không cho phép đơn hàng không được phân bổ.
5. Không có split penalty, unassigned penalty hoặc handling cost trong bài toán.
6. Năng lực kho được tính bằng **số đơn hàng**, không phải số sản phẩm.
7. Tồn kho được quản lý riêng theo từng SKU tại từng kho.
8. Mục tiêu là tối thiểu hóa tổng chi phí vận chuyển.
9. Dataset hợp lệ về cấu trúc không đồng nghĩa với bài toán có nghiệm.
10. Chỉ kết luận `INFEASIBLE` khi có bằng chứng chứng minh không tồn tại phương án đầy đủ.

### 1.4. Nguồn dữ liệu

Đăng ký nguồn gốc, giấy phép và phân loại observed/derived/simulated/assumed của toàn bộ dữ liệu nằm tại [`docs/data-sources.md`](docs/data-sources.md). Tóm tắt:

| Nguồn | Loại | Giấy phép | Nơi lưu canonical | Raw nguồn |
| :--- | :--- | :--- | :--- | :--- |
| Fixture tổng hợp tự sinh | Synthetic (không phải dữ liệu thực) | MIT của repository | `data/samples/` | Không cần |
| Legacy demo | Synthetic, **không phải Policy A** | MIT của repository | `data/legacy/benchmark_data.json` | Không cần |
| UCI Online Retail | Dữ liệu giao dịch thực + scenario derived/simulated | CC BY 4.0 | `data/real_world/real_online_retail_*.json` | `data/raw/uci_online_retail/` (local, git-ignored) |
| Olist Brazilian E-Commerce (qua mirror Hugging Face) | Dữ liệu marketplace thực + scenario derived/simulated | CC BY-NC-SA 4.0 | `data/real_world/olist/real_olist_*.json` | `data/raw/olist_brazilian_ecommerce/` (local, git-ignored) |

Không có dataset nào chứa tồn kho/năng lực kho quan sát thực tế; các trường này được ghi rõ là derived/simulated/assumed trong `metadata.field_provenance`. Chi tiết nguồn, URL, hash, báo cáo và lệnh tái lập: [`docs/data-sources.md`](docs/data-sources.md).

Chuẩn sử dụng dữ liệu bắt buộc (phân loại, PII, raw local-only, attribution, giới hạn thương mại của Olist): [`docs/data-usage-policy.md`](docs/data-usage-policy.md). Thông báo giấy phép và ghi công bên thứ ba: [`THIRD_PARTY_DATA_NOTICES.md`](THIRD_PARTY_DATA_NOTICES.md).

---

## 2. Tổng quan nghiệp vụ

### 2.1. Các khái niệm chính

| Khái niệm | Ý nghĩa | Trường dữ liệu tiêu biểu |
| :--- | :--- | :--- |
| **Đơn hàng (Order)** | Yêu cầu giao một tập SKU với số lượng xác định. | `order_id`, `items`, `shipping_costs` |
| **Kho (Warehouse)** | Địa điểm fulfillment có tồn kho và năng lực xử lý. | `warehouse_id`, `capacity_orders`, `inventory` |
| **SKU** | Một loại sản phẩm cụ thể. | `sku_id`, `name` |
| **Tồn kho (Inventory)** | Số lượng khả dụng của từng SKU tại từng kho. | `inventory` dạng `{sku_id: số nguyên ≥ 0}` |
| **Năng lực xử lý (Capacity)** | Số đơn tối đa kho có thể xử lý trong một đợt. | `capacity_orders` |
| **Chi phí vận chuyển** | Chi phí giao toàn bộ một đơn từ một kho. | `shipping_costs` dạng `{warehouse_id: số thực ≥ 0}` |
| **Phân bổ (Allocation)** | Gán mỗi đơn cho đúng một kho và tính tổng chi phí. | Kết quả `order_id → warehouse_id` |

### 2.2. Ví dụ nghiệp vụ

Xét dataset mẫu [`data/samples/sample_small.json`](data/samples/sample_small.json):

- Hai kho: `WH-01` và `WH-02`, mỗi kho có `capacity_orders = 2`.
- Hai SKU: `SKU-A`, `SKU-B`.
- Ba đơn hàng:
  - `ORD-001`: 2 × `SKU-A`, 1 × `SKU-B`.
  - `ORD-002`: 3 × `SKU-A`.
  - `ORD-003`: 4 × `SKU-B`.

Một phương án hợp lệ đã được kiểm chứng bằng feasibility checker:

| Đơn hàng | Kho được gán | Chi phí vận chuyển |
| :--- | :--- | ---: |
| `ORD-001` | `WH-01` | 4.0 |
| `ORD-002` | `WH-01` | 5.0 |
| `ORD-003` | `WH-02` | 3.0 |
| **Tổng** | | **12.0** |

Phương án này thỏa mãn:

- Mỗi đơn đúng một kho.
- `WH-01` nhận 2 đơn, không vượt `capacity_orders = 2`.
- `WH-02` nhận 1 đơn, không vượt `capacity_orders = 2`.
- Tồn kho từng SKU tại từng kho không bị vượt.

> Đây là một phương án **hợp lệ và đã được kiểm chứng**, không phải tuyên bố tối ưu toàn cục. Việc chứng minh tối ưu thuộc phạm vi solver MILP của TV3.

### 2.3. Split shipment và phạm vi hiện tại

**Split shipment** là việc giao một đơn hàng từ hai hoặc nhiều kho. Cách làm này có thể tăng chi phí đóng gói, xử lý và giao hàng, đồng thời làm trải nghiệm khách hàng phức tạp hơn.

Trong **Policy A hiện hành**, split shipment **không được phép**. Một đơn chỉ được gán cho một kho và kho đó phải có đủ toàn bộ số lượng của mọi SKU trong đơn. Không có split penalty hoặc unassigned penalty trong mô hình hiện tại.

Các tài liệu cũ có nhắc đến Policy B (cho phép chia đơn hoặc bỏ đơn với penalty) chỉ được giữ làm tham chiếu lịch sử; chúng không phải chính sách đang áp dụng.

---

## 3. Mục tiêu và phạm vi

### 3.1. Đã triển khai

- JSON Schema chuẩn cho dataset Policy A, bộ 10 fixture synthetic (small, medium, large, infeasible và 6 edge case) và 8 dataset thực-world-derived (4 UCI Online Retail, 4 Olist).
- Validator schema/semantic, generator deterministic feasible-by-construction, feasibility checker vét cạn.
- Solver Baseline (greedy deterministic) và MILP (SciPy `milp` / HiGHS) trong `src/logimind/algorithms/`.
- FastAPI backend với các endpoint health liveness/readiness, datasets, allocations run/compare/simulate, benchmarks run-all và lịch sử runs; giới hạn tài nguyên cấu hình được; SQLite lưu dataset/run/allocations và seed toàn bộ 18 dataset chuẩn khi khởi động.
- React 19 + Vite 6 + TypeScript strict + Tailwind CSS 4 frontend gọi API thật: Dashboard, quản lý kho/đơn, tối ưu và so sánh Baseline/MILP, mô phỏng What-If, báo cáo/CSV, lịch sử SQLite, provenance dữ liệu và hiển thị tiền tệ theo dataset (VND/GBP/BRL).
- 182 automated Python tests (dataset, solver, API, health/resource limits, database, end-to-end workflow, real-world data), 13 Vitest frontend tests, 11 Playwright browser E2E tests và benchmark Baseline/MILP (10 fixture + large-scale 300 đơn).
- CI gồm repository hygiene, TV2 dataset/feasibility, lint + pytest có coverage gate, frontend typecheck/test coverage/build và Playwright E2E.
- Tài liệu Policy A: data dictionary, API contract, architecture, testing strategy, ADR-001..005, báo cáo audit.

### 3.2. Đang thực hiện

- Rà soát tính nhất quán tài liệu với implementation sau audit 2026-12-21.
- Mở rộng kiểm thử trình duyệt ngoài Chromium, kiểm thử tải và accessibility.

### 3.3. Chưa triển khai

- Xác thực người dùng, rate limit theo người dùng và dependency/security scanning bắt buộc ngoài `npm audit`.
- Đóng gói canonical validator vào wheel độc lập.

### 3.4. Dự kiến phát triển

- TV6 bổ sung security scanning, kiểm thử tải và required status checks.
- TV4 bổ sung kiểm thử mobile/accessibility và tối ưu tiếp bundle nếu cần.
- TV5 gia cố xác thực, rate limiting và giám sát khi triển khai công khai.

---

## 4. Tính năng chính

Chỉ các tính năng dưới đây có bằng chứng trong repository:

| Tính năng | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| Canonical dataset schema (JSON Schema Draft 2020-12) | Đã triển khai | [`data/schema/dataset.schema.json`](data/schema/dataset.schema.json) |
| 10 fixture chuẩn Policy A | Đã triển khai | [`data/samples/`](data/samples/) |
| Validator schema + semantic | Đã triển khai | [`scripts/validate_dataset.py`](scripts/validate_dataset.py) |
| Generator deterministic, feasible by construction | Đã triển khai | [`scripts/generate_dataset.py`](scripts/generate_dataset.py) |
| Feasibility checker vét cạn | Đã triển khai | [`scripts/check_feasibility.py`](scripts/check_feasibility.py) |
| 182 Python tests + 13 Vitest component tests + 11 Playwright E2E tests | Đã triển khai | [`tests/`](tests/), [`src/frontend/src/`](src/frontend/src/), [`src/frontend/e2e/`](src/frontend/e2e/) |
| Frontend TypeScript (strict), coverage gates và bundle splitting | Đã triển khai | [`src/frontend/tsconfig.json`](src/frontend/tsconfig.json), [`src/frontend/vitest.config.js`](src/frontend/vitest.config.js), [`src/frontend/vite.config.js`](src/frontend/vite.config.js) |
| CI hygiene + TV2 dataset/feasibility + lint/pytest coverage + frontend tests/build + Playwright E2E | Đã triển khai | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |
| Policy A API contract & implementation | Đã triển khai | [`docs/api-contract.md`](docs/api-contract.md), `src/logimind/backend/` |
| Legacy nearest-warehouse prototype | Có, nhưng **không phải Policy A** | [`scripts/validate_orders.py`](scripts/validate_orders.py) |
| Baseline/MILP solver | Đã triển khai | `src/logimind/algorithms/` |
| Backend API, SQLite, frontend | Đã triển khai | `src/logimind/backend/`, `src/frontend/` |
| Lịch sử run từ SQLite | Đã triển khai | `GET /api/v1/runs`, `GET /api/v1/runs/{run_id}` |

---

## 5. Kiến trúc hệ thống

### 5.1. Sơ đồ tổng thể

```mermaid
flowchart LR
    subgraph Implemented["Đã triển khai"]
        Schema["JSON Schema"]
        Samples["10 fixture chuẩn"]
        Validator["validate_dataset.py"]
        Generator["generate_dataset.py"]
        Checker["check_feasibility.py"]
        Tests["182 Python + 13 Vitest + 11 Playwright"]
        FE["React + Vite frontend"]
        API["FastAPI backend"]
        Solver["Baseline / MILP solver"]
        DB[("SQLite")]
    end

    Schema --> Validator
    Samples --> Validator
    Validator --> Checker
    Samples --> Checker
    Generator --> Samples
    Tests -.-> Validator
    Tests -.-> Checker
    FE --> API
    API --> Solver
    API --> DB
    Solver --> Samples
```

**Ghi chú:** frontend gọi backend qua `/api/v1`, backend điều phối solver và lưu kết quả chạy vào SQLite. Legacy prototype `scripts/validate_orders.py` vẫn là minh họa, không thuộc Policy A.

### 5.2. Vai trò các thành phần

| Thành phần | Vai trò | Trạng thái |
| :--- | :--- | :--- |
| **Data module (TV2)** | Schema, fixture, validator, generator, feasibility checker | Đã triển khai |
| **Optimization engine (TV3)** | Baseline heuristic, MILP, solver adapter | Đã triển khai, có unit test và benchmark |
| **Backend API (TV5)** | FastAPI, validation, điều phối solver, persistence | Đã triển khai, có contract test |
| **Database (TV5)** | SQLite lưu dataset/run/allocation | Đã triển khai |
| **Frontend (TV4)** | React + Vite, hiển thị kết quả và utilization | Đã triển khai, gọi API thật |
| **Testing & Integration (TV6)** | Contract, integration, E2E, benchmark report | Có test dataset, solver, API và benchmark; E2E trình duyệt chưa có |

Chi tiết kiến trúc đề xuất: [`docs/architecture.md`](docs/architecture.md).

---

## 6. Nguyên lý hoạt động

### 6.1. Luồng dữ liệu đã triển khai

```mermaid
flowchart TD
    A["generate_dataset.py<br/>sinh dataset deterministic"] --> B["data/samples/*.json"]
    B --> C["validate_dataset.py<br/>schema + semantic"]
    C -->|PASS| D["check_feasibility.py<br/>vét cạn bài toán nhỏ"]
    C -->|FAIL| X["Báo lỗi, không xử lý tiếp"]
    D -->|FEASIBLE| E["Trả assignment + tổng chi phí"]
    D -->|INFEASIBLE| F["Chứng minh không có phương án"]
    D -->|UNKNOWN| G["Đạt giới hạn tìm kiếm<br/>không kết luận infeasible"]
    A --> H["tests/test_datasets.py"]
    C --> H
    D --> H
```

### 6.2. Luồng API đã triển khai

1. Client gửi `dataset_id` hoặc dataset inline đến `POST /api/v1/allocations/run` (hoặc `POST /api/v1/allocations/compare` để chạy cả Baseline và MILP).
2. Backend validate dataset theo canonical schema.
3. Nếu dataset không hợp lệ: trả `400 VALIDATION_ERROR`.
4. Nếu hợp lệ: gọi solver.
5. Solver trả một trong các trạng thái `OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `NO_SOLUTION_FOUND`, `ERROR`.
6. Backend trả allocation (mỗi đơn đúng một kho), utilization theo số đơn và tổng shipping cost.

Đặc tả chi tiết: [`docs/api-contract.md`](docs/api-contract.md).

---

## 7. Mô hình tối ưu hóa

Mô hình hiện hành là **Policy A**. Ký hiệu:

- $I$: tập đơn hàng.
- $J$: tập kho.
- $K$: tập SKU.
- $q_{ik}$: số lượng SKU $k$ đơn $i$ cần.
- $s_{jk}$: tồn kho SKU $k$ tại kho $j$.
- $C_j$: số đơn tối đa kho $j$ xử lý (`capacity_orders`).
- $c_{ij}$: chi phí giao toàn bộ đơn $i$ từ kho $j$.
- $x_{ij} \in \{0,1\}$: bằng 1 nếu đơn $i$ được gán cho kho $j$.

**Hàm mục tiêu:**

$$
\min \sum_{i \in I}\sum_{j \in J} c_{ij} x_{ij}
$$

**Các ràng buộc:**

1. Mỗi đơn đúng một kho:
   $$
   \sum_{j \in J} x_{ij} = 1 \quad \forall i \in I
   $$
2. Không vượt tồn kho từng SKU:
   $$
   \sum_{i \in I} q_{ik} x_{ij} \le s_{jk} \quad \forall j \in J,\ k \in K
   $$
3. Không vượt năng lực xử lý theo số đơn:
   $$
   \sum_{i \in I} x_{ij} \le C_j \quad \forall j \in J
   $$
4. Tuyến không khả dụng:
   $$
   x_{ij} = 0 \quad \text{nếu kho } j \text{ không có trong } shipping\_costs \text{ của đơn } i
   $$

Không có biến đơn chưa phân bổ, không có split penalty, không có unassigned penalty và không có handling cost. Nếu không tồn tại phương án thỏa mãn tất cả ràng buộc, bài toán **infeasible**; dataset vẫn có thể hợp lệ về cấu trúc.

Mô hình đầy đủ và ví dụ: [`docs/mathematical-model.md`](docs/mathematical-model.md).

---

## 8. Công nghệ sử dụng

| Thành phần | Công nghệ | Vai trò | Trạng thái |
| :--- | :--- | :--- | :--- |
| Ngôn ngữ | Python `>= 3.10` | Data tooling, legacy prototype, test | Đã dùng |
| Schema | JSON Schema Draft 2020-12 | Đặc tả dataset Policy A | Đã dùng |
| Validation | `jsonschema>=4.18` | Validator, generator, checker | Đã dùng |
| Testing | `unittest`, `pytest>=7` + `pytest-cov`, `vitest`, Testing Library, `@playwright/test` | 182 Python tests (coverage 83.74%, gate 75%) + 13 frontend tests (coverage 85.3% statements, gate 80/75/70/80) + 11 Playwright E2E | Đã dùng |
| Typecheck | TypeScript 5.9 (`tsc --noEmit`, strict) | Kiểm tra frontend trước Vite build | Đã dùng |
| Lint | `ruff>=0.1` (dev extra) | `ruff check src scripts tests` trong CI | Đã dùng |
| CI/CD | GitHub Actions | Hygiene + TV2 dataset/feasibility + lint/pytest coverage + frontend tests/build + Playwright E2E | Đã dùng |
| Backend | FastAPI | REST API `/api/v1` | Đã triển khai |
| Database | SQLite | Persistence dataset/run/allocation | Đã triển khai |
| Frontend | React 19 + Vite 6 + TypeScript 5.9 + Tailwind CSS 4 + Recharts + lucide-react | Giao diện quản trị giàu trực quan, gọi API thật; Vitest coverage; bundle tách chunk | Đã triển khai |
| Optimization | SciPy/HiGHS + greedy baseline | Baseline heuristic và MILP | Đã triển khai |

Quyết định solver SciPy/HiGHS được ghi tại [ADR-005](docs/decisions/0005-use-scipy-highs-milp-solver.md) (thay thế ADR-001 đề xuất PuLP); ADR-002 (FastAPI) và ADR-003 (SQLite `sqlite3` trực tiếp) đã được chấp nhận; ADR-004 (Policy A) đã được chấp nhận.

---

## 9. Cấu trúc thư mục

```text
LogiMind/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.md
│   │   ├── feature_request.md
│   │   └── task.md
│   ├── workflows/ci.yml
│   └── pull_request_template.md
├── data/
│   ├── README.md
│   ├── legacy/benchmark_data.json
│   ├── samples/
│   │   ├── sample_small.json
│   │   ├── sample_medium.json
│   │   ├── sample_large.json
│   │   ├── sample_infeasible.json
│   │   ├── edge_tight_capacity.json
│   │   ├── edge_tight_inventory.json
│   │   ├── edge_equal_costs.json
│   │   ├── edge_zero_stock.json
│   │   ├── edge_unavailable_route.json
│   │   └── edge_infeasible_stock.json
│   ├── real_world/              # UCI Online Retail (CC BY 4.0) scenarios
│   │   ├── real_online_retail_observed.json
│   │   ├── real_online_retail_derived.json
│   │   ├── real_online_retail_simulated.json
│   │   ├── real_online_retail_infeasible.json
│   │   ├── olist/               # Olist-derived (CC BY-NC-SA 4.0) scenarios
│   │   └── README.md
│   ├── raw/                     # Local raw downloads only (git-ignored)
│   └── schema/dataset.schema.json
├── docs/
│   ├── decisions/
│   │   ├── 0001-choice-of-optimization-solver-library.md
│   │   ├── 0002-choice-of-backend-framework.md
│   │   ├── 0003-choice-of-database-engine.md
│   │   ├── 0004-allocation-policy-a.md
│   │   └── README.md
│   ├── project-management/
│   │   ├── integration-plan.md
│   │   ├── project-status.md
│   │   ├── repository-cleanup-plan.md
│   │   ├── task-tracker.md
│   │   └── test-plan.md
│   ├── audit/
│   │   ├── final-audit-report.md
│   │   ├── initial-audit.md
│   │   └── test-results.md
│   ├── reference/project-analysis.docx
│   ├── api-contract.md
│   ├── architecture.md
│   ├── data-dictionary.md
│   ├── data-sources.md
│   ├── data-usage-policy.md
│   ├── git-workflow.md
│   ├── glossary.md
│   ├── index.md
│   ├── integration-guide.md
│   ├── mathematical-model.md
│   ├── project-overview.md
│   ├── requirements.md
│   ├── team-responsibilities.md
│   └── testing-strategy.md
├── scripts/
│   ├── README.md
│   ├── check_feasibility.py
│   ├── generate_dataset.py
│   ├── validate_dataset.py
│   └── validate_orders.py
├── reports/
│   ├── audit/
│   │   ├── REPOSITORY_MAP.md
│   │   ├── REQUIREMENTS_AUDIT.md
│   │   ├── OPTIMIZATION_AUDIT.md
│   │   ├── BACKEND_API_AUDIT.md
│   │   ├── FRONTEND_AUDIT.md
│   │   ├── TESTING_REPORT.md
│   │   ├── DOCUMENTATION_AUDIT.md
│   │   ├── IMPLEMENTATION_LOG.md
│   │   └── FINAL_COMPLETION_REPORT.md
│   ├── optimization/
│   │   ├── benchmark.md
│   │   └── benchmark_results.json
│   └── real-world-data/         # Source manifests, quality, experiments
├── src/
│   ├── README.md
│   ├── logimind/
│   │   ├── algorithms/          # baseline, MILP, adapter
│   │   └── backend/             # FastAPI API, services, SQLite
│   └── frontend/                # React + Vite app (src/frontend/)
├── tests/
│   ├── README.md
│   ├── algorithms/
│   ├── integration/
│   ├── e2e/
│   ├── real_world/
│   ├── test_backend_api.py
│   └── test_datasets.py
├── LICENSE
├── THIRD_PARTY_DATA_NOTICES.md
├── .editorconfig
├── .env.example
├── .gitattributes
├── .gitignore
├── CHANGELOG.md
├── CLAUDE.md
├── CONTRIBUTING.md
├── README.md
└── pyproject.toml
```

Các thư mục `src/logimind/`, `src/frontend/`, `tests/algorithms/`, `tests/integration/` và `tests/e2e/` đã có implementation. `tests/unit/` vẫn chỉ là quy ước dự kiến; xem [`tests/README.md`](tests/README.md).

---

## 10. Yêu cầu hệ thống

### 10.1. Bắt buộc

- **Python 3.10 trở lên** (`pyproject.toml` yêu cầu `>=3.10`; CI dùng Python 3.10).
- **Git**.
- **`jsonschema>=4.18`** cho validator, generator và feasibility checker.
- **Backend:** `fastapi`, `uvicorn` (extra `backend`) và `scipy` (extra `optimization`).
- **Frontend:** Node.js + npm trong `src/frontend/`.
- SQLite có sẵn trong Python; không cần server database bên ngoài.

### 10.2. Tùy chọn

- `pytest>=7` và `pytest-cov>=4` nếu muốn chạy test/coverage bằng pytest.
- `ruff>=0.1` nếu muốn lint.
- Có thể cài tất cả qua extra `dev`.

### 10.3. Môi trường đã xác minh

- CI: Ubuntu, Python 3.10.
- Kiểm thử cục bộ trong quá trình phát triển: Linux, Python 3.15.
- Windows/macOS chưa được xác minh trong repository.

---

## 11. Cài đặt và cấu hình

### 11.1. Clone repository

```bash
git clone https://github.com/NTbankey1/LogiMind.git
cd LogiMind
```

### 11.2. Tạo môi trường ảo

```bash
python3 --version          # yêu cầu >= 3.10
python3 -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
```

### 11.3. Cài dependencies

```bash
# Cài đầy đủ dev extra (jsonschema, pytest, ruff)
pip install -e ".[dev]"

# Hoặc cài thêm backend + solver
pip install -e ".[dev,backend,optimization]"
```

Frontend cài dependencies riêng:

```bash
npm --prefix src/frontend install
```

Legacy prototype `scripts/validate_orders.py` chỉ dùng thư viện chuẩn; không cần cài thêm.

### 11.4. Cấu hình môi trường

Backend đọc các biến sau (xem [`.env.example`](.env.example)):

- `PORT`, `HOST` — cổng/địa chỉ khi chạy `uvicorn`.
- `LOGIMIND_DB_PATH` — đường dẫn SQLite (mặc định `data/logimind_backend.sqlite3`).
- `LOGIMIND_CORS_ORIGINS` — danh sách origin được phép, phân tách bằng dấu phẩy (mặc định Vite dev/preview trên localhost).
- `LOGIMIND_DEFAULT_SOLVER_TIME_LIMIT_SECONDS` / `LOGIMIND_MAX_SOLVER_TIME_LIMIT_SECONDS` — thời gian giải mặc định (30 giây) và tối đa được chấp nhận (300 giây).
- `LOGIMIND_MAX_REQUEST_BODY_BYTES` — giới hạn body JSON (mặc định `1048576`, quá giới hạn trả `413 PAYLOAD_TOO_LARGE`).
- `LOGIMIND_MAX_DATASET_WAREHOUSES` / `LOGIMIND_MAX_DATASET_ORDERS` / `LOGIMIND_MAX_DATASET_SKUS` — giới hạn kích thước dataset (mặc định 100/1000/200, quá giới hạn trả `400 VALIDATION_ERROR`).

Frontend đọc `VITE_API_BASE_URL` (mặc định `/api/v1`, được Vite proxy tới `http://127.0.0.1:8000`; đổi target proxy bằng `LOGIMIND_BACKEND_URL` khi cổng 8000 đã được dùng bởi dịch vụ khác).

Không cần tạo `.env` để chạy các thành phần hiện có. Không commit `.env` thật.

### 11.5. Database và dữ liệu

- SQLite được khởi tạo tự động khi backend khởi động và seed **cả hai nhóm dữ liệu canonical**:
  - 10 dataset synthetic trong `data/samples/` (nhãn `synthetic`),
  - 8 dataset thực-derived trong `data/real_world/` (UCI) và `data/real_world/olist/` (Olist) (nhãn `real-derived`).
- API `/api/v1/datasets` trả kèm `source`, `source_license`, `is_synthetic`, `is_derived`, `scenario_type`, `currency`; UI hiển thị nhãn nguồn/giấy phép của dataset đang chọn, định dạng tiền theo currency (`₫`, `£`, `R$`) và cho phép chạy Baseline/MILP/Compare trên cả dữ liệu ảo lẫn dữ liệu thực-derived mà không cần nạp thủ công.
- Raw files trong `data/raw/` chỉ cần khi muốn tái tạo lại dataset thực từ nguồn; không bắt buộc để chạy ứng dụng.
- Dữ liệu legacy (`data/legacy/benchmark_data.json`) chỉ dành cho prototype, không được seed vào backend Policy A.

---

## 12. Chạy dự án

Tất cả lệnh dưới đây chạy từ thư mục gốc repository.

### 12.1. Validate toàn bộ fixture Policy A

```bash
python scripts/validate_dataset.py data/samples/
```

Kết quả mong đợi: 10 dòng `[PASS]`, `10 datasets validated.`, `0 validation errors.`, exit code `0`.

Validate thêm hai bộ dữ liệu thực-derived canonical:

```bash
python scripts/validate_dataset.py data/real_world/
python scripts/validate_dataset.py data/real_world/olist/
```

Kết quả mong đợi: mỗi lệnh `4 datasets validated.` và `0 validation errors.`.

### 12.2. Kiểm tra feasibility cho bài toán nhỏ

```bash
python scripts/check_feasibility.py data/samples/sample_small.json
python scripts/check_feasibility.py data/samples/sample_infeasible.json
python scripts/check_feasibility.py data/samples/edge_infeasible_stock.json
python scripts/check_feasibility.py data/samples/sample_small.json --json
```

Status có thể là `FEASIBLE`, `INFEASIBLE`, `UNKNOWN`, `INVALID`. Exit code: `0` cho `FEASIBLE`/`INFEASIBLE`, `1` cho `INVALID`, `2` cho `UNKNOWN`.

### 12.3. Sinh dataset mới

```bash
python scripts/generate_dataset.py \
  --warehouses 4 \
  --orders 20 \
  --skus 5 \
  --seed 20261111 \
  --output data/samples/generated.json
```

Generator tạo dataset feasible theo cách dựng. Cùng tham số và seed tạo JSON giống nhau trên cùng phiên bản Python. File `generated.json` chỉ nên commit sau khi được review thành fixture chính thức.

### 12.4. Chạy legacy prototype

```bash
python scripts/validate_orders.py
```

Script đọc `data/legacy/benchmark_data.json`, tính khoảng cách Euclidean và gán đơn cho kho gần nhất còn đủ năng lực. Đây là prototype minh họa, **không phải Policy A** và không phải solver tối ưu.

### 12.5. Chạy backend và frontend

Backend (FastAPI + SQLite):

```bash
PYTHONPATH=src uvicorn logimind.backend.main:app --host 127.0.0.1 --port 8000
```

Kiểm tra: `curl http://127.0.0.1:8000/api/v1/health`.

Frontend (React + Vite, proxy `/api` tới backend):

```bash
npm --prefix src/frontend run dev
```

Mở `http://localhost:5173`. API contract đầy đủ: [`docs/api-contract.md`](docs/api-contract.md).

Kiểm tra lịch sử đã lưu:

```bash
curl http://127.0.0.1:8000/api/v1/runs
```

Nếu cổng 8000 đã bị dịch vụ khác chiếm, chạy backend ở cổng khác và trỏ Vite proxy:

```bash
PYTHONPATH=src uvicorn logimind.backend.main:app --host 127.0.0.1 --port 8010
LOGIMIND_BACKEND_URL=http://127.0.0.1:8010 npm --prefix src/frontend run dev
```

Chụp lại bộ ảnh/video demo UI (tự khởi động backend + Vite với SQLite tạm, thay thế
`docs/audit/ui-demo/`):

```bash
npm --prefix src/frontend run demo:capture
```

Xem gallery ảnh/video tại [`docs/audit/ui-demo/index.html`](docs/audit/ui-demo/index.html)
và mô tả chi tiết trong [`docs/audit/ui-demo/README.md`](docs/audit/ui-demo/README.md).

### 12.6. Kiểm tra cú pháp JSON

```bash
python -m json.tool data/samples/sample_small.json > /dev/null
python -m json.tool data/legacy/benchmark_data.json > /dev/null
```

---

## 13. Kiểm thử

### 13.1. Bộ test hiện có

- Files: [`tests/test_datasets.py`](tests/test_datasets.py), [`tests/test_backend_api.py`](tests/test_backend_api.py), [`tests/algorithms/`](tests/algorithms/), [`tests/integration/`](tests/integration/), [`tests/e2e/`](tests/e2e/), [`src/frontend/src/`](src/frontend/src/), [`src/frontend/e2e/`](src/frontend/e2e/).
- Số lượng: **182 Python tests** (`pytest`), **13 Vitest frontend tests** và **11 Playwright browser E2E tests**.
- Công cụ: `unittest` (chuẩn), tương thích `pytest`; Vitest + React Testing Library + jsdom; Playwright cho trình duyệt.
- Phạm vi:
  - Dataset: schema và semantic validation; duplicate ID, unknown field, inventory thiếu, stock/capacity/cost âm; `NaN`/`Infinity`, boolean trong trường số; Policy B fields bị reject; generator deterministic và feasible; feasibility statuses cho toàn bộ fixture; search limit trả `UNKNOWN`, không trả `INFEASIBLE`.
  - Solver: ràng buộc Policy A, objective, MILP, edge cases, timeout/status mapping, randomized đối chiếu vét cạn.
  - API: contract `POST /allocations/run`, `POST /allocations/compare`, `POST /allocations/simulate`, `POST /benchmarks/run-all`, `GET /datasets`, `GET /runs`, `GET /runs/{run_id}`, health liveness/readiness với kiểm tra SQLite thực tế, giới hạn thời gian/body/kích thước dataset, validation/lỗi/404/413/422/500/503.
  - Database: transaction, foreign key cascade, unique constraint, round-trip run/allocation, connection đóng đúng.
  - Frontend unit/component: API client errors/envelopes; format tiền tệ/CSV/provenance; App dashboard, provenance, chọn dataset synthetic và real-world, compare, điều hướng lịch sử/báo cáo.
  - E2E: dataset → validate → optimize → verify → API → SQLite → history; và 11 kịch bản trình duyệt (khởi động/provenance, 18 dataset synthetic + real-world, compare sample-medium, infeasible, lịch sử SQLite sau reload, What-If simulate, benchmark run-all, UCI observed, Olist derived/BRL, Olist infeasible).

### 13.2. Chạy test

```bash
# unittest (CI dùng lệnh này)
python -m unittest discover -s tests -v

# pytest (tùy chọn; CI dùng coverage gate 75%)
python -m pytest -q --cov=logimind --cov=scripts --cov-fail-under=75

# Frontend typecheck, component tests + coverage gate, build
npm --prefix src/frontend run typecheck
npm --prefix src/frontend run test:coverage
npm --prefix src/frontend run build

# Playwright browser E2E (tự khởi động backend + Vite với SQLite tạm)
npm --prefix src/frontend run test:e2e
```

### 13.3. Trạng thái kiểm thử thực tế

Đã chạy trong quá trình phát triển:

```text
python -m pytest -q --cov=logimind --cov=scripts --cov-fail-under=75
182 passed, coverage 83.74%

npm --prefix src/frontend run test:coverage
13 passed, coverage 85.3% statements / 82% branches / 73.52% functions / 86.72% lines

npm --prefix src/frontend run test:e2e
11 passed
```

Lần kiểm chứng 2026-12-22 (giao diện tích hợp + real-world data): `182 passed` (Python coverage 83.74%), `13 passed` (Vitest coverage đạt gate 80/75/70/80), `11 Playwright passed`, `ruff check src scripts tests` sạch, `npm --prefix src/frontend run build` thành công không còn cảnh báo chunk >500 kB (chunk lớn nhất `charts` ~446,55 kB). Báo cáo lịch sử audit: [`reports/audit/POST_AUDIT_IMPROVEMENTS.md`](reports/audit/POST_AUDIT_IMPROVEMENTS.md) và [`reports/audit/TESTING_REPORT.md`](reports/audit/TESTING_REPORT.md).

### 13.4. Chưa có test cho

- Trình duyệt khác Chromium, mobile viewport và accessibility tự động.
- Kiểm thử tải và hành vi nhiều request đồng thời.
- Dependency/security scanning ngoài `npm audit` và kiểm thử xác thực/rate limit.

Không có tuyên bố các phần này đã được kiểm thử.

---

## 14. Kết quả và đánh giá

### 14.1. Kết quả đã xác minh

10 fixture chuẩn đã được validate và kiểm tra feasibility:

| Fixture | Kích thước (kho / đơn / SKU) | Trạng thái |
| :--- | :--- | :--- |
| `sample_small.json` | 2 / 3 / 2 | `FEASIBLE` |
| `sample_medium.json` | 4 / 20 / 5 | `FEASIBLE` |
| `sample_large.json` | 8 / 60 / 10 | `FEASIBLE` |
| `sample_infeasible.json` | 2 / 3 / 1 | `INFEASIBLE` (thiếu capacity) |
| `edge_tight_capacity.json` | 2 / 3 / 1 | `FEASIBLE` |
| `edge_tight_inventory.json` | 2 / 2 / 2 | `FEASIBLE` |
| `edge_equal_costs.json` | 2 / 2 / 1 | `FEASIBLE` |
| `edge_zero_stock.json` | 2 / 2 / 2 | `FEASIBLE` |
| `edge_unavailable_route.json` | 2 / 2 / 1 | `FEASIBLE` |
| `edge_infeasible_stock.json` | 2 / 1 / 1 | `INFEASIBLE` (thiếu stock) |

Validator: **10 datasets validated, 0 validation errors**.

Test suite: **182 Python tests pass** (coverage 83.74%); **13 Vitest frontend tests pass** (coverage 85.3% statements); **11 Playwright browser E2E tests pass**.

### 14.2. Kết quả benchmark Baseline và MILP

Kết quả chạy trên 10 fixture (3 lần mỗi thuật toán, SciPy/HiGHS, giới hạn 30 giây) được lưu tại [`reports/optimization/benchmark.md`](reports/optimization/benchmark.md) và [`reports/optimization/benchmark_results.json`](reports/optimization/benchmark_results.json). Benchmark quy mô lớn (300 đơn / 12 kho / 15 SKU, seed 20261221) nằm tại [`reports/optimization/large_scale_benchmark.md`](reports/optimization/large_scale_benchmark.md) và [`large_scale_benchmark_results.json`](reports/optimization/large_scale_benchmark_results.json). Tóm tắt:

- `sample_small`: Baseline và MILP cùng chi phí `12.0`.
- `sample_medium`: MILP giảm chi phí so với Baseline (`192.82` → `172.14`).
- `sample_large`: Baseline không tìm được nghiệm đầy đủ; MILP tìm được nghiệm tối ưu chi phí `406.02`.
- `sample_infeasible` và `edge_infeasible_stock`: MILP kết luận `INFEASIBLE`; Baseline chỉ báo `NO_SOLUTION_FOUND`.
- `generated 300x12x15`: Baseline `NO_SOLUTION_FOUND` (0/300); MILP `OPTIMAL` chi phí `1686.92` (300/300, gap 0.0, trung vị ~4.13 giây).

Số liệu chi tiết và cách tái lập nằm trong báo cáo benchmark.

---

## 15. Thành viên và phân công

Theo [`docs/team-responsibilities.md`](docs/team-responsibilities.md), dự án có 6 vai trò chức năng:

| Vai trò | Phạm vi | Trạng thái trong repository |
| :--- | :--- | :--- |
| **TV1** | Phân tích nghiệp vụ và mô hình toán | Policy A model và requirements đã có |
| **TV2** | Dữ liệu và test dataset | Schema, fixture, generator, validator, checker, 60 tests |
| **TV3** | Thuật toán tối ưu | Baseline/MILP, unit test, benchmark trong `src/logimind/algorithms/` |
| **TV4** | Frontend | React + Vite trong `src/frontend/`, gọi API thật |
| **TV5** | Backend và database | FastAPI + SQLite trong `src/logimind/backend/` |
| **TV6** | Tích hợp, kiểm thử, báo cáo | Có test dataset, solver, API, benchmark; 11 Playwright E2E trình duyệt với backend thật |

Tên thành viên, GitHub handle và deadline hiện là `TBD` trong tài liệu chính thức; README không tự gán tên hoặc tài khoản.

---

## 16. Trạng thái phát triển và Roadmap

### 16.1. Đã hoàn thành

- Canonical Policy A data contract và data dictionary.
- 10 fixture chuẩn (4 fixture kích thước + 6 edge case).
- Validator, generator, feasibility checker.
- Baseline heuristic và MILP solver.
- FastAPI backend, SQLite persistence và API contract tests.
- React 19 + Vite 6 + TypeScript strict + Tailwind CSS 4 frontend gọi API thật, hiển thị provenance/tiền tệ, so sánh Baseline/MILP, What-If và lịch sử từ SQLite; 13 Vitest test với coverage gate và bundle splitting.
- 182 Python tests (coverage gate 75%) + 11 Playwright browser E2E tests + benchmark Baseline/MILP (gồm large-scale 300 đơn).
- CI hygiene + TV2 dataset/feasibility + lint/pytest coverage + frontend test/build + Playwright E2E.
- ADR-004 và ADR-005, tài liệu Policy A và báo cáo audit trong `reports/audit/`.

### 16.2. Đang thực hiện

- Rà soát tài liệu dự án đồng bộ với implementation sau audit 2026-12-21.
- Mở rộng E2E sang trình duyệt khác Chromium, mobile/accessibility và kiểm thử tải.

### 16.3. Chưa triển khai

- Xác thực người dùng, rate limit theo người dùng và dependency/security scanning bắt buộc ngoài `npm audit`.
- Đóng gói canonical validator vào wheel độc lập.

### 16.4. Dự kiến

- TV6 bổ sung security scanning, load tests và required status checks.
- TV5 gia cố xác thực, rate limiting và giám sát khi triển khai công khai.
- TV4 bổ sung E2E đa trình duyệt/accessibility và tối ưu UI nếu cần.

---

## 17. Đóng góp

Quy trình đầy đủ nằm trong [`CONTRIBUTING.md`](CONTRIBUTING.md). Tóm tắt:

1. Tạo branch theo mẫu `<type>/<short-description>` (`feat/`, `fix/`, `docs/`, `test/`, `refactor/`, `chore/`).
2. Không push trực tiếp vào `main`; mọi thay đổi đi qua Pull Request.
3. Commit theo Conventional Commits.
4. Chạy các kiểm tra liên quan trước khi mở PR:

   ```bash
   python scripts/validate_dataset.py data/samples/
   python -m pytest -q
   python -m ruff check src
   npm --prefix src/frontend run build
   ```

5. Ghi rõ phần đã kiểm tra và phần chưa kiểm tra trong PR.
6. Không commit `.env`, database, cache, build artifact hoặc dữ liệu lớn.

Nếu chưa có test cho module đang sửa, hãy nêu rõ thay vì tuyên bố đã kiểm thử.

---

## 18. Tài liệu tham khảo

| Tài liệu | Nội dung |
| :--- | :--- |
| [docs/index.md](docs/index.md) | Trung tâm tài liệu và lộ trình đọc theo vai trò |
| [docs/glossary.md](docs/glossary.md) | Thuật ngữ Việt–Anh dùng thống nhất |
| [docs/project-overview.md](docs/project-overview.md) | Bối cảnh, mục tiêu, phạm vi dự án |
| [docs/requirements.md](docs/requirements.md) | Yêu cầu nghiệp vụ và tiêu chí nghiệm thu |
| [docs/mathematical-model.md](docs/mathematical-model.md) | Mô hình Policy A, ràng buộc và ví dụ |
| [docs/data-dictionary.md](docs/data-dictionary.md) | Canonical data contract và legacy appendix |
| [docs/data-sources.md](docs/data-sources.md) | Nguồn dữ liệu, giấy phép, raw manifest và phân loại observed/derived/simulated/assumed |
| [docs/data-usage-policy.md](docs/data-usage-policy.md) | Chuẩn sử dụng dữ liệu: phân loại, PII, raw local-only, attribution và giới hạn thương mại |
| [THIRD_PARTY_DATA_NOTICES.md](THIRD_PARTY_DATA_NOTICES.md) | Ghi công và giấy phép dữ liệu bên thứ ba (UCI, Olist) |
| [docs/api-contract.md](docs/api-contract.md) | Hợp đồng API Policy A và trạng thái solver |
| [docs/architecture.md](docs/architecture.md) | Kiến trúc thành phần và luồng dữ liệu |
| [docs/integration-guide.md](docs/integration-guide.md) | Checklist bàn giao giữa các module |
| [docs/testing-strategy.md](docs/testing-strategy.md) | Chiến lược test, invariant và edge case |
| [docs/team-responsibilities.md](docs/team-responsibilities.md) | Vai trò TV1–TV6 |
| [docs/decisions/README.md](docs/decisions/README.md) | Chỉ mục ADR và trạng thái quyết định |
| [docs/decisions/0004-allocation-policy-a.md](docs/decisions/0004-allocation-policy-a.md) | Quyết định chọn Policy A |
| [docs/project-management/project-status.md](docs/project-management/project-status.md) | Trạng thái dự án và blocker |
| [data/README.md](data/README.md) | Danh mục fixture và lệnh dữ liệu |
| [reports/real-world-data/FINAL_REPORT.md](reports/real-world-data/FINAL_REPORT.md) | Báo cáo validation dữ liệu UCI Online Retail |
| [reports/real-world-data/OLIST_FINAL_REPORT.md](reports/real-world-data/OLIST_FINAL_REPORT.md) | Báo cáo validation dữ liệu Olist |
| [scripts/README.md](scripts/README.md) | Hướng dẫn validator/generator/checker/prototype |
| [tests/README.md](tests/README.md) | Hướng dẫn chạy và mở rộng test |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Quy trình branch, commit, PR và review |

---

## 19. Giấy phép

Repository được cấp phép theo **MIT License** — xem file [`LICENSE`](LICENSE). Khai báo trong [`pyproject.toml`](pyproject.toml) là `license = { text = "MIT" }`. Giấy phép MIT chỉ áp dụng cho code và fixture synthetic của LogiMind; dữ liệu bên thứ ba trong `data/real_world/` giữ giấy phép riêng (UCI Online Retail: CC BY 4.0; Olist: CC BY-NC-SA 4.0). Xem [`THIRD_PARTY_DATA_NOTICES.md`](THIRD_PARTY_DATA_NOTICES.md) và [`docs/data-usage-policy.md`](docs/data-usage-policy.md).
