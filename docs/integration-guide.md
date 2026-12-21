# Hướng dẫn tích hợp & bàn giao module: LogiMind

> **Trạng thái cập nhật 2026-12-22:** Các module TV1–TV5 đã được triển khai trong repository và kiểm chứng bằng 182 Python test + 13 Vitest frontend test + 11 Playwright browser E2E test; xem [`reports/audit/`](../reports/audit/) và [`project-status.md`](project-management/project-status.md). Các mục đánh dấu `[ ]` còn lại dưới đây phản ánh phần chưa hoàn tất (E2E đa trình duyệt/accessibility, sign-off ngoài repository, xác thực/rate limit).

## 1. Tổng quan & nguyên tắc bàn giao

Để 6 thành viên (TV1 đến TV6) làm việc song song mà không chặn nhau hoặc tạo nghẽn tích hợp, quá trình phát triển được điều hành bằng **hợp đồng bàn giao tường minh**.

Mỗi ranh giới module có:

- một bên cung cấp và một bên tiêu thụ được chỉ định;
- định dạng đầu vào và đầu ra được quy định rõ;
- một **Checklist bàn giao** chuẩn phải hoàn thành trước khi merge nhánh tính năng vào `main`.

**Chính sách hiện hành:** Policy A (phân bổ nghiêm ngặt không tách đơn), ghi tại [ADR-004](decisions/0004-allocation-policy-a.md). Hợp đồng bộ dữ liệu chuẩn là [`data/schema/dataset.schema.json`](../data/schema/dataset.schema.json) cùng [`docs/data-dictionary.md`](data-dictionary.md); hợp đồng API là [api-contract.md](api-contract.md). Ánh xạ trường/quy tắc TV1–TV6 nằm tại [Hợp đồng API §6](api-contract.md#6-tv1tv6-integration-mapping).

---

## 2. Sơ đồ phụ thuộc & bàn giao giữa các vai trò

```mermaid
flowchart TD
    TV1["TV1: Mô hình toán học & quy tắc"] -->|Hợp đồng mô hình| TV3["TV3: Thuật toán Baseline & MILP"]
    TV1 -->|Quy tắc nghiệp vụ| TV2["TV2: Dữ liệu & bộ dữ liệu"]

    TV2 -->|Bộ dữ liệu mẫu & schema| TV3
    TV2 -->|Fixture seed cơ sở dữ liệu| TV5["TV5: Backend & SQLite"]
    TV2 -->|Fixture edge case| TV6["TV6: QA & tích hợp"]

    TV3 -->|Callable / Adapter bộ giải| TV5
    TV3 -->|Kết quả benchmark| TV6

    TV4["TV4: Giao diện Frontend"] <-->|Hợp đồng API JSON| TV5

    TV5 -->|Endpoint đã tích hợp| TV6
    TV4 -->|Luồng E2E| TV6

    TV6 -->|Demo & báo cáo test cuối kỳ| Faculty["Giảng viên & các bên liên quan"]
```

---

## 3. Checklist bàn giao chuẩn theo module

Khi một vai trò hoàn thành mốc, họ phải kiểm tra và công bố checklist trong Pull Request tương ứng.

### 3.1. TV1 (Mô hình toán học) $\to$ TV3 & TV2

- [x] **Hạng mục:** `docs/mathematical-model.md` được hình thức hóa đầy đủ.
- [x] **Đầu vào & tham số:** ký hiệu chỉ số rõ ràng, đơn vị và biên của tham số.
- [x] **Ràng buộc:** phương trình toán học không mơ hồ cho công suất, tồn kho theo SKU và gán một kho cho mỗi đơn.
- [x] **Chính sách không khả thi:** quy tắc cụ thể khi cầu vượt cung dưới Policy A (kết quả không khả thi; không có penalty cho đơn chưa gán).
- [x] **Kiểm chứng:** có kiểm chứng thủ công trên ví dụ nhỏ 2 kho.
- [ ] **Phối hợp hạ nguồn:** đã hoàn tất buổi walkthrough với TV3 và TV2 (sign-off ngoài repository).

---

### 3.2. TV2 (Dữ liệu & bộ dữ liệu benchmark) $\to$ TV3, TV5, TV6

- [x] **Hạng mục:** `data/samples/` có mười fixture Policy A chuẩn (nhỏ, vừa, lớn, không khả thi và sáu edge case).
- [x] **Tuân thủ schema:** dữ liệu hợp lệ theo `data/schema/dataset.schema.json` và `docs/data-dictionary.md`.
- [x] **Script kiểm tra:** `scripts/validate_dataset.py` kiểm tra một file hoặc một thư mục.
- [x] **Bộ kiểm chứng khả thi:** `scripts/check_feasibility.py` trả `FEASIBLE`/`INFEASIBLE`/`UNKNOWN`/`INVALID` cho bài toán nhỏ.
- [x] **Generator:** `scripts/generate_dataset.py` sinh bộ dữ liệu tất định, khả thi theo cách dựng.
- [x] **Hạn chế đã biết:** các fixture cố ý không khả thi được ghi tại `data/README.md`.
- [x] **Test tự động:** `tests/test_datasets.py` (60 test).
- [x] **Phối hợp hạ nguồn:** TV3/TV5 dùng cùng canonical validator và test trên fixture chuẩn; xác nhận ngoài repository vẫn khuyến nghị.

---

### 3.3. TV3 (Thuật toán) $\to$ TV5 & TV6

- [x] **Hạng mục:** module thuật toán trong `src/logimind/algorithms/`, cung cấp callable `optimize(dataset, algorithm, time_limit_seconds=...)` (tên thực tế thay cho đề xuất `solve_allocation`).
- [x] **Tuân thủ Policy A:** mỗi đơn được gán cho đúng một kho và giao đầy đủ; không có phương án dự phòng tách đơn hoặc bỏ đơn.
- [x] **Cài đặt Baseline:** greedy deterministic theo `(order_id)` và `(shipping_cost, warehouse_id)`.
- [x] **Cài đặt MILP:** SciPy/HiGHS, biến nhị phân trên cặp hợp lệ E, ràng buộc giao đủ/tồn kho/công suất.
- [x] **Ngữ nghĩa trạng thái:** trả `OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `NO_SOLUTION_FOUND` hoặc `ERROR` theo [Hợp đồng API §5](api-contract.md#5-solver-status-semantics-and-timeout-handling).
- [x] **Tái lập:** bộ giải tất định trên cùng đầu vào.
- [x] **Minh chứng benchmark:** [`reports/optimization/benchmark.md`](../reports/optimization/benchmark.md) cho thấy chi phí MILP ≤ Baseline khi cả hai có nghiệm.
- [x] **Unit test:** 54 test trong `tests/algorithms/`, chạy pass (gồm randomized đối chiếu vét cạn).

---

### 3.4. TV4 (Frontend) $\to$ TV5 & TV6

- [x] **Hạng mục:** dashboard UI trong `src/frontend/`.
- [x] **API contract:** frontend gọi trực tiếp API thật (`src/api.ts`), không dùng mock hardcoded; `VITE_API_BASE_URL`/Vite proxy cấu hình được.
- [x] **Thành phần trực quan:**
  - Chọn dataset và thuật toán (`COMPARE`/`BASELINE`/`MILP`).
  - Biểu đồ so sánh chi phí và bảng trạng thái Baseline/MILP.
  - Thống kê năng lực/công suất kho.
  - Chi tiết gán đơn cho kho và lịch sử từ SQLite.
- [x] **Thiết kế responsive:** CSS breakpoint 1100px/760px; đã chụp demo mobile.
- [x] **Phối hợp hạ nguồn:** gọi API thật của backend TV5; có 13 Vitest component/unit test và 11 Playwright browser E2E test với backend thật + SQLite tạm (`src/frontend/e2e/`).

---

### 3.5. TV5 (Backend & cơ sở dữ liệu) $\to$ TV4 & TV6

- [x] **Hạng mục:** ứng dụng REST API trong `src/logimind/backend/` và SQLite (`sqlite3` trực tiếp).
- [x] **Tuân thủ hợp đồng:** endpoint bám sát `docs/api-contract.md`; inline dataset đi qua canonical validator trước khi lưu/giải.
- [x] **Tích hợp bộ giải:** backend gọi `logimind.algorithms.optimize` với `parameters.time_limit_seconds`.
- [x] **Lưu trữ:** dataset/run/allocation được lưu và đọc lại qua `GET /api/v1/runs` và `/runs/{run_id}`.
- [x] **Xử lý lỗi/trạng thái:** `400` validation, `422` INFEASIBLE, `200` OPTIMAL/FEASIBLE/NO_SOLUTION_FOUND, `500` solver error, `404` not found; timeout không trả `504`.
- [x] **Cấu trúc phản hồi:** một `warehouse_id` mỗi đơn, utilization theo `capacity_orders`, không có trường split/penalty/handling.
- [x] **Script chạy cục bộ:** `PYTHONPATH=src uvicorn logimind.backend.main:app --host 127.0.0.1 --port 8000` (hoặc cổng khác) được ghi trong README.

---

### 3.6. TV6 (Tích hợp, kiểm thử & báo cáo) $\to$ Nhóm & giảng viên

- [ ] **Hạng mục:** bộ kiểm thử tự động (`tests/`), workflow kiểm chứng, báo cáo thuyết trình cuối kỳ.
- [x] **Bộ E2E (API/DB + trình duyệt):** `tests/e2e/test_e2e_workflow.py` chạy Seed Data → Backend API → Solver → kiểm chứng Database; `src/frontend/e2e/` có 11 Playwright browser E2E test chạy với backend thật và SQLite tạm.
- [x] **Test lỗi & không khả thi:** edge case trong `docs/testing-strategy.md` được bao phủ bởi `tests/algorithms/test_policy_a_edge_cases.py`, `tests/integration/` và `tests/e2e/`.
- [ ] **CI pass:** cấu hình 5 job đã có (thêm Playwright E2E); trạng thái xanh trên GitHub cho nhánh post-audit cần xác nhận khi mở PR (không tự merge).
- [x] **Hướng dẫn demo:** README §12 và `docs/audit/ui-demo/` (ảnh/video demo).
