# Theo dõi nhiệm vụ LogiMind

> **Chủ sở hữu:** Project Lead / TV6
> **Kiểm chứng lần cuối:** 2026-12-21
> **Baseline:** nhánh `feat/integration-audit`; trạng thái chi tiết và minh chứng xem [`project-status.md`](project-status.md), [`TESTING_REPORT.md`](../../reports/audit/TESTING_REPORT.md) và [`FINAL_COMPLETION_REPORT.md`](../../reports/audit/FINAL_COMPLETION_REPORT.md).

Từ vựng trạng thái: **Completed**, **In Progress**, **Blocked**, **Not Started**, **Unable to Verify**.
"Minh chứng" là artifact trong repository hoặc bản ghi GitHub, không phải ước lượng nỗ lực.

### TV1 — Yêu cầu nghiệp vụ và mô hình toán học

| ID | Hạng mục bàn giao | Tiêu chí nghiệm thu | Trạng thái | Minh chứng |
| :--- | :--- | :--- | :--- | :--- |
| TV1-01 | Xác nhận quyết định chính sách Policy A và ngữ nghĩa tham số | Quyết định Policy A được ghi; tham số mô hình rõ ràng | **Completed** (trong repo) | [mathematical-model](../mathematical-model.md); [requirements](../requirements.md); [ADR-004](../decisions/0004-allocation-policy-a.md) |
| TV1-02 | Baseline yêu cầu FR01–FR08 và T1–T9 | Yêu cầu không mơ hồ, truy vết tới mã test | **Completed** | [requirements §5–§7](../requirements.md); [REQUIREMENTS_AUDIT](../../reports/audit/REQUIREMENTS_AUDIT.md) |
| TV1-03 | Bàn giao mô hình cho TV2/TV3 kèm ví dụ | Ví dụ tính tay tái lập; implementation tuân thủ | **Completed** | [model §6–§9](../mathematical-model.md); `tests/algorithms/` |

### TV2 — Dữ liệu và bộ dữ liệu kiểm thử

| ID | Hạng mục bàn giao | Tiêu chí nghiệm thu | Trạng thái | Minh chứng |
| :--- | :--- | :--- | :--- | :--- |
| TV2-01 | Schema dữ liệu chuẩn | Một schema Policy A bao phủ kho, tồn kho theo SKU, đơn hàng, `capacity_orders`, chi phí | **Completed** | [schema](../../data/schema/dataset.schema.json); [data dictionary](../data-dictionary.md) |
| TV2-02 | Fixture benchmark | 10 fixture (nhỏ/vừa/lớn/không khả thi + 6 edge case) pass schema | **Completed** | `data/samples/`; [data/README.md](../../data/README.md) |
| TV2-03 | Generator, validator, feasibility checker | Script chạy được, tất định, từ chối dữ liệu lỗi rõ ràng | **Completed** | [scripts/README.md](../../scripts/README.md); `tests/test_datasets.py` (60 test) |
| TV2-04 | Đồng bộ tài liệu dữ liệu | Từ điển, README và fixture khớp nhau | **Completed** | [data dictionary](../data-dictionary.md); [data/README.md](../../data/README.md) |

### TV3 — Thuật toán tối ưu

| ID | Hạng mục bàn giao | Tiêu chí nghiệm thu | Trạng thái | Minh chứng |
| :--- | :--- | :--- | :--- | :--- |
| TV3-01 | Cài đặt heuristic baseline | Đúng thứ tự order_id và phá hòa `(shipping_cost, warehouse_id)`; không sửa input | **Completed** | `src/logimind/algorithms/baseline/greedy.py`; `tests/algorithms/test_baseline.py` |
| TV3-02 | Cài đặt MILP | SciPy/HiGHS trên E; giao đủ, tồn kho SKU, công suất đơn; trạng thái đúng | **Completed** | `src/logimind/algorithms/milp/`; [ADR-005](../decisions/0005-use-scipy-highs-milp-solver.md) |
| TV3-03 | Adapter bộ giải | `optimize(dataset, algorithm, time_limit_seconds=...)`; xử lý lỗi/timeout/validation | **Completed** | `src/logimind/algorithms/optimizer.py`; `result.py` |
| TV3-04 | Test thuật toán và benchmark | Unit test bất biến/edge case; MILP ≤ Baseline khi cả hai có nghiệm | **Completed** | 54 test trong `tests/algorithms/`; [benchmark](../../reports/optimization/benchmark.md) |

### TV4 — Frontend

| ID | Hạng mục bàn giao | Tiêu chí nghiệm thu | Trạng thái | Minh chứng |
| :--- | :--- | :--- | :--- | :--- |
| TV4-01 | Khung ứng dụng frontend | Ứng dụng khởi động bằng lệnh được ghi | **Completed** | `src/frontend/`; [frontend README](../../src/frontend/README.md) |
| TV4-02 | Dashboard phân bổ | Chọn dataset/thuật toán, xem phân bổ, chi phí, utilization, lỗi | **Completed** | `src/frontend/src/App.tsx` |
| TV4-03 | Tích hợp API | Gọi API thật; hiển thị trạng thái OPTIMAL/FEASIBLE/INFEASIBLE/NO_SOLUTION_FOUND/ERROR | **Completed** | `src/frontend/src/api.ts`; [api-contract](../api-contract.md) |
| TV4-04 | Minh chứng sẵn sàng E2E | Luồng UI chạy được với backend thật | **Completed** | `src/frontend/e2e/` (11 Playwright test); `src/frontend/src/App.test.tsx` (3 Vitest test); `docs/audit/ui-demo/` (ảnh/video cập nhật 2026-12-22) |

### TV5 — Backend và cơ sở dữ liệu

| ID | Hạng mục bàn giao | Tiêu chí nghiệm thu | Trạng thái | Minh chứng |
| :--- | :--- | :--- | :--- | :--- |
| TV5-01 | Cài đặt API | Endpoint khớp contract: health, datasets, runs, allocations run/compare; envelope và lỗi đúng | **Completed** | `src/logimind/backend/api.py`; `tests/integration/test_backend_extended.py` |
| TV5-02 | Lưu trữ SQLite | Schema/migration lưu dataset, run, allocation, diagnostic; không commit DB | **Completed** | `src/logimind/backend/db.py`; `tests/integration/test_database.py`; [ADR-003](../decisions/0003-choice-of-database-engine.md) |
| TV5-03 | Tích hợp bộ giải và timeout | Gọi `optimize` với time limit; map status đúng; timeout không thành INFEASIBLE | **Completed** | `src/logimind/backend/services.py`; `tests/integration/test_backend_extended.py` |
| TV5-04 | Test backend | Contract/integration test pass trên SQLite và fixture | **Completed** | `tests/test_backend_api.py` (3) + `tests/integration/` (32) |

### TV6 — Tích hợp, kiểm thử, báo cáo

| ID | Hạng mục bàn giao | Tiêu chí nghiệm thu | Trạng thái | Minh chứng |
| :--- | :--- | :--- | :--- | :--- |
| TV6-01 | Bộ tài liệu quản lý dự án | Trạng thái, tracker, kế hoạch tích hợp/test khớp implementation | **Completed** | tài liệu này; [project-status](project-status.md); [integration-plan](integration-plan.md); [test-plan](test-plan.md) |
| TV6-02 | Truy vết yêu cầu và test | T1–T9 và EDGE-01–10 ánh xạ tới test và minh chứng | **Completed** | [test-plan](test-plan.md); [REQUIREMENTS_AUDIT](../../reports/audit/REQUIREMENTS_AUDIT.md) |
| TV6-03 | Bộ kiểm thử | 182 Python test + 13 Vitest frontend + 11 Playwright E2E chạy được cục bộ và trong CI, có coverage gate | **Completed** | `tests/`, `src/frontend/src/`, `src/frontend/e2e/`; [POST_AUDIT_IMPROVEMENTS](../../reports/audit/POST_AUDIT_IMPROVEMENTS.md) |
| TV6-04 | Job CI kiểm thử | CI cài dependency, lint toàn bộ, chạy test có coverage, typecheck/build frontend và Playwright E2E | **In Progress** — cấu hình đã có; required status check cần bật trên GitHub | [ci.yml](../../.github/workflows/ci.yml) |
| TV6-05 | Test hợp đồng, tích hợp và E2E | Bao phủ solver, API, SQLite, luồng dataset → API → solver → DB, trình duyệt | **Completed** | `tests/integration/`, `tests/e2e/test_e2e_workflow.py`, `src/frontend/e2e/` |
| TV6-06 | Quy trình bug tracking | Bug có bước tái hiện, mức độ, minh chứng đóng | **Not Started** — quy trình GitHub Issues chưa vận hành | `.github/ISSUE_TEMPLATE/` tồn tại |
| TV6-07 | Benchmark và báo cáo cuối kỳ | So sánh Baseline/MILP, benchmark quy mô lớn, báo cáo test, audit, hoàn thành | **Completed** | [benchmark](../../reports/optimization/benchmark.md); [large benchmark](../../reports/optimization/large_scale_benchmark.md); `reports/audit/` |

## Ghi chú

- Không có thành viên GitHub handle/deadline thực tế trong repository; giữ `TBD` theo quy tắc của dự án.
- Đợt audit ban đầu 2026-12-21 đã commit `90bd9f6`, push và merge vào `main` qua PR #21 (merge commit `3d25607`). Các thay đổi post-audit nằm trên nhánh `fix/post-audit-improvements` dựa trên `main`, chưa commit/push.
