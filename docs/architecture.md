# Kiến trúc hệ thống: LogiMind

> **Trạng thái:** Đã triển khai và kiểm chứng (cập nhật 2026-12-22). Repository có schema Policy A, 10 fixture synthetic + 8 dataset real-world-derived (UCI Online Retail, Olist), validator, generator, bộ kiểm chứng khả thi, solver Baseline/MILP trong `src/logimind/algorithms/`, backend FastAPI + SQLite trong `src/logimind/backend/`, frontend React 19 + Vite + TypeScript strict + Tailwind CSS 4 trong `src/frontend/`, cùng prototype cũ `scripts/validate_orders.py`. Bộ test tự động hiện có **182 Python test**, **13 Vitest frontend test** và **11 Playwright browser E2E test** (xem [`reports/audit/POST_AUDIT_IMPROVEMENTS.md`](../reports/audit/POST_AUDIT_IMPROVEMENTS.md)). Phần chưa triển khai được ghi rõ ở cuối tài liệu (xác thực người dùng, rate limit theo người dùng, đóng gói validator, E2E đa trình duyệt).

## 1. Triết lý kiến trúc

LogiMind tách thành bốn lớp:

1. **Trình bày (Frontend — TV4):** React 19 + Vite + Tailwind CSS 4 trong `src/frontend/`, gọi API thật qua `src/frontend/src/api.ts`; hiển thị Dashboard, danh mục kho/đơn, chạy tối ưu/so sánh Baseline/MILP, mô phỏng What-If, benchmark suite, báo cáo CSV, provenance/tiền tệ và lịch sử chạy.
2. **Dịch vụ & lưu trữ (Backend & DB — TV5):** FastAPI trong `src/logimind/backend/` với envelope JSON thống nhất, kiểm tra request/dataset, điều phối solver và SQLite persistence (`sqlite3` chuẩn, không ORM).
3. **Tính toán (Engine tối ưu — TV3):** heuristic greedy Baseline và mô hình MILP bằng SciPy `milp` (HiGHS) trong `src/logimind/algorithms/`.
4. **Dữ liệu & kiểm chứng (TV2 & TV6):** canonical JSON Schema + mười fixture trong `data/`, công cụ `scripts/validate_dataset.py`, `generate_dataset.py`, `check_feasibility.py`, và bộ test trong `tests/`.

## 2. Sơ đồ thành phần

```mermaid
graph TD
    subgraph Client ["Tầng client (TV4)"]
        UI["React + Vite + TypeScript SPA<br/>src/frontend/src/App.tsx"]
        APIClient["api.ts"]
        UI --> APIClient
    end

    subgraph Server ["Backend FastAPI (TV5)"]
        API["api.py<br/>/api/v1/*"]
        Service["services.py<br/>validate + run/compare"]
        Repo["db.py<br/>sqlite3 trực tiếp"]
        DB[("SQLite<br/>data/logimind_backend.sqlite3")]
        API --> Service
        API --> Repo
        Repo <--> DB
    end

    subgraph Optimization ["Engine tối ưu (TV3)"]
        Adapter["optimizer.py<br/>optimize()"]
        Validator["scripts/validate_dataset.py<br/>(TV2 schema + semantic)"]
        Baseline["baseline/greedy.py<br/>Greedy deterministic"]
        MILP["milp/solver.py<br/>SciPy milp / HiGHS"]
        Adapter --> Validator
        Adapter --> Baseline
        Adapter --> MILP
    end

    subgraph Fixtures ["Dữ liệu & kiểm chứng (TV2, TV6)"]
        TestData["data/samples/*.json<br/>data/schema/dataset.schema.json"]
        Tools["validate_dataset.py<br/>generate_dataset.py<br/>check_feasibility.py"]
        TestHarness["tests/<br/>unit, integration, e2e"]
        Tools --> TestData
    end

    APIClient -->|"GET /health, /datasets, /runs<br/>POST /allocations/run, /compare, /simulate, /benchmarks/run-all"| API
    Service -->|"dataset canonical"| Adapter
    Adapter -->|"status, allocations, utilization, diagnostics"| Service
    TestData -.-> Repo
    TestHarness -.-> API
    TestHarness -.-> Adapter
```

### 2.1. Ánh xạ repository (thực tế)

| Thành phần | Vị trí |
| :--- | :--- |
| Engine tối ưu (baseline + MILP + adapter) | `src/logimind/algorithms/` |
| Backend FastAPI, service, cấu hình | `src/logimind/backend/` |
| Truy cập dữ liệu SQLite | `src/logimind/backend/db.py` |
| Frontend React + Vite | `src/frontend/` |
| Bộ dữ liệu benchmark | `data/samples/` |
| Schema bộ dữ liệu dạng máy đọc | `data/schema/dataset.schema.json` |
| Tiện ích bảo trì và sinh dữ liệu | `scripts/` |
| Unit test solver | `tests/algorithms/` |
| Integration test backend + database | `tests/integration/` |
| End-to-end workflow test | `tests/e2e/` |
| Test dataset/validator TV2 | `tests/test_datasets.py` |
| Báo cáo audit | `reports/audit/` |
| Tài liệu kỹ thuật | `docs/` |
| Prototype cũ (không phải Policy A) | `scripts/validate_orders.py`, `data/legacy/benchmark_data.json` |

## 3. Công nghệ sử dụng và ADR

| Thành phần | Công nghệ thực tế | ADR | Trạng thái |
| :--- | :--- | :--- | :--- |
| **Engine tối ưu** | Python `scipy.optimize.milp` (HiGHS) + greedy baseline | [ADR-005](decisions/0005-use-scipy-highs-milp-solver.md) (thay [ADR-001](decisions/0001-choice-of-optimization-solver-library.md)) | Đã triển khai |
| **Framework backend** | FastAPI + `uvicorn`; kiểm tra request/dataset thủ công bằng JSON envelope + canonical TV2 validator | [ADR-002](decisions/0002-choice-of-backend-framework.md) | Đã triển khai |
| **Cơ sở dữ liệu** | SQLite qua module chuẩn `sqlite3` (không ORM) | [ADR-003](decisions/0003-choice-of-database-engine.md) | Đã triển khai |
| **Framework frontend** | React 19 + Vite 6 + TypeScript 5.9 (strict) + Tailwind CSS 4 + Recharts + lucide-react; Vitest + Testing Library | — | Đã triển khai |
| **Bộ kiểm thử** | `pytest` (182 test, coverage 83.74%, gate 75%) + `unittest` cho test TV2/backend contract + Vitest (13 test, coverage gate 80/75/70/80) + Playwright E2E (11 test) | — | Đã triển khai |
| **Chính sách phân bổ** | Policy A — mỗi đơn đúng một kho, giao đủ, không split/penalty | [ADR-004](decisions/0004-allocation-policy-a.md) | Đã triển khai |

## 4. Luồng dữ liệu end-to-end

```mermaid
sequenceDiagram
    autonumber

    actor User as Nhân viên điều phối
    participant FE as Frontend React (TV4)
    participant BE as FastAPI /api/v1 (TV5)
    participant VAL as TV2 validator
    participant SOLVER as Engine tối ưu (TV3)
    participant DB as SQLite (TV5)

    User->>FE: Chọn dataset, thuật toán (COMPARE/BASELINE/MILP)
    FE->>BE: POST /api/v1/allocations/compare hoặc /allocations/run
    Note over FE,BE: dataset_id hoặc dataset inline + parameters.time_limit_seconds

    activate BE
    BE->>BE: Kiểm tra envelope request (JSON object, algorithm, parameters)
    opt Request không hợp lệ
        BE-->>FE: 400 VALIDATION_ERROR kèm details theo trường
        FE-->>User: Hiển thị lỗi
    end

    alt dataset_id
        BE->>DB: Load dataset đã lưu (404/400 nếu không có)
        DB-->>BE: Canonical dataset JSON
    else dataset inline
        BE->>BE: Lấy payload inline
    end

    BE->>VAL: Validate canonical schema + semantic Policy A
    alt Dataset không hợp lệ
        VAL-->>BE: errors
        BE-->>FE: 400 VALIDATION_ERROR (không ghi DB)
        FE-->>User: Hiển thị chi tiết lỗi dataset
    end

    opt Dataset inline hợp lệ
        BE->>DB: Upsert dataset
    end

    BE->>SOLVER: optimize(dataset, algorithm, time_limit_seconds)
    activate SOLVER
    alt algorithm = MILP
        SOLVER->>SOLVER: Dựng MILP trên cặp hợp lệ E, chạy HiGHS branch-and-cut
        Note over SOLVER: Dừng khi chứng minh tối ưu hoặc hết time_limit_seconds
    else algorithm = BASELINE
        SOLVER->>SOLVER: Sắp order_id, greedy theo (shipping_cost, warehouse_id)
    end
    SOLVER-->>BE: status, termination_reason, allocations, utilization, diagnostics
    deactivate SOLVER

    BE->>DB: Lưu allocation_runs + allocation_results
    alt status = OPTIMAL hoặc FEASIBLE
        BE-->>FE: 200 OK + payload kết quả
        FE->>User: Hiển thị phân bổ (một kho mỗi đơn), chi phí, utilization, lịch sử
    else status = NO_SOLUTION_FOUND
        BE-->>FE: 200 OK - allocations rỗng, shipping_cost null
        FE->>User: Giải thích chưa có phương án đầy đủ (không kết luận vô nghiệm)
    else status = INFEASIBLE
        BE-->>FE: 422 INFEASIBLE (lần chạy vẫn được lưu lịch sử)
        FE-->>User: Báo không tồn tại phương án Policy A đầy đủ
    else status = ERROR
        BE-->>FE: 400 VALIDATION_ERROR hoặc 500 SOLVER_ERROR
        FE-->>User: Hiển thị chi tiết lỗi có cấu trúc
    end
    deactivate BE
```

Ngữ nghĩa trạng thái (`OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `NO_SOLUTION_FOUND`, `ERROR`) và quy tắc timeout theo [Hợp đồng API](api-contract.md) §5. Khi bộ giải chạm `time_limit_seconds`, API trả `200` với `FEASIBLE` (nếu đã có phương án đầy đủ) hoặc `NO_SOLUTION_FOUND` (nếu chưa); không trả `504`. Kết quả lưu trong SQLite được đọc lại qua `GET /api/v1/runs` và `GET /api/v1/runs/{run_id}`, và frontend trang Lịch sử gọi các endpoint này.

### 4.1. Endpoint thực tế

| Method | Path | Mục đích |
| :--- | :--- | :--- |
| GET | `/api/v1/health/live` | Liveness probe (không phụ thuộc SQLite) |
| GET | `/api/v1/health/ready` | Readiness probe (truy vấn SQLite read-only; `503 SERVICE_UNAVAILABLE` nếu lỗi) |
| GET | `/api/v1/health` | Tương thích: liveness + readiness, kiểm tra SQLite thực tế |
| GET | `/api/v1/datasets` | Danh sách metadata dataset đã seed/lưu |
| GET | `/api/v1/datasets/{dataset_id}` | Dataset canonical đầy đủ (`404 NOT_FOUND` nếu thiếu) |
| GET | `/api/v1/runs` | Lịch sử run mới nhất (lọc `dataset_id`, `limit` 1..200) |
| GET | `/api/v1/runs/{run_id}` | Chi tiết một run kèm allocations |
| POST | `/api/v1/allocations/run` | Chạy một thuật toán (`BASELINE` hoặc `MILP`) |
| POST | `/api/v1/allocations/compare` | Chạy và so sánh cả hai thuật toán trên cùng dataset |

## 5. Quy tắc bảo mật và ranh giới

1. **Ranh giới cục bộ:** mọi thành phần chạy cục bộ hoặc trong container nhẹ; CORS giới hạn qua `LOGIMIND_CORS_ORIGINS`.
2. **Xác thực đầu vào:** mọi dataset (inline hoặc đã lưu) đi qua canonical TV2 schema/semantic validator trước khi giải hoặc ghi DB; dataset lỗi không được upsert.
3. **Bảo vệ tài nguyên bộ giải:** backend áp đặt `parameters.time_limit_seconds` (mặc định 30 giây, tối đa cấu hình 300 giây), giới hạn body JSON (mặc định 1 MiB, `413 PAYLOAD_TOO_LARGE`) và giới hạn số warehouse/order/SKU (mặc định 100/1000/200, `400 VALIDATION_ERROR`); endpoint đồng bộ chạy trong process, chưa có rate limit/xác thực cho triển khai công khai.
4. **Toàn vẹn dữ liệu:** SQLite dùng foreign key `ON DELETE CASCADE`, unique `(run_id, order_id)`, CHECK chi phí không âm; connection được đóng sau mỗi thao tác.

## 6. Giới hạn đã biết

- Đã có 11 Playwright browser E2E test trong `src/frontend/e2e/` chạy với backend thật và SQLite tạm; luồng API + SQLite vẫn được kiểm chứng trong `tests/e2e/test_e2e_workflow.py`. E2E hiện chỉ chạy Chromium.
- Frontend dùng TypeScript strict (`tsc --noEmit`), 13 Vitest component/unit test với coverage gate 80/75/70/80 (hiện 85.3/82/73.52/86.72%); bundle đã tách chunk nên không còn cảnh báo >500 kB.
- Đã có coverage gate Python 75% (hiện 83.74%) và frontend; chưa có xác thực người dùng, rate limit theo người dùng, dependency/security scanning ngoài `npm audit`.
- `src/logimind/algorithms/optimizer.py` vẫn nạp canonical validator từ `scripts/validate_dataset.py` trong repository checkout (phù hợp cách chạy editable install); cần giải quyết nếu đóng gói wheel độc lập.
- `src/logimind/backend/schemas.py` mới chứa định nghĩa `TypedDict` tài liệu hóa payload, chưa được FastAPI dùng làm request/response model.
