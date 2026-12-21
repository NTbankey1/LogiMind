# Initial Repository Audit — LogiMind

> **Tài liệu lịch sử:** bản chụp ngày 2026-12-07 trước đợt audit 2026-12-21. Nhiều phát hiện bên dưới đã được xử lý; xem báo cáo hiện hành tại [`reports/audit/`](../../reports/audit/).

Ngày kiểm tra: 2026-12-07  
Nhánh hiện tại: `main` (`fe2238b`, sau PR #17)

---

## 1. Tóm tắt hiện trạng từng thành phần

| Thành phần | Trạng thái | Nhận xét chính |
| :--- | :--- | :--- |
| **Core / TV1 (Policy A)** | Hoạt động | Logic Policy A (1 đơn → 1 kho, không chia nhỏ, ràng buộc tồn kho & công suất, chi phí vận chuyển) được cài đặt nhất quán trong `src/logimind/algorithms/`. |
| **Data / TV2** | Hoạt động | Có canonical schema (`data/schema/dataset.schema.json`), 10 dataset mẫu/edge-case (`data/samples/`), generator, validator (`scripts/validate_dataset.py`), feasibility checker (`scripts/check_feasibility.py`), và bộ test `tests/test_datasets.py`. |
| **Optimization / TV3** | Hoạt động (thiếu env) | Có Greedy Baseline (`baseline/greedy.py`), MILP (`milp/solver.py` dùng `scipy.optimize.milp` / HiGHS), result validator (`result.py`), benchmark (`reports/optimization/benchmark.py`), và 5 file test trong `tests/algorithms/`. |
| **Backend / TV5** | Hoạt động (thiếu env) | FastAPI (`src/logimind/backend/`), SQLite (`db.py`), gọi trực tiếp `optimize()` từ `logimind.algorithms`, có contract test (`tests/test_backend_api.py`). |
| **Frontend / TV4** | **Chưa hoàn thiện (Mock)** | `src/frontend/src/main.jsx` (54 dòng) là prototype React/Vite dùng **100% dữ liệu & thuật toán giả lập**, chưa kết nối Backend API `/api/v1/*`, chưa có TypeScript, chưa có test. |
| **Documentation / TV6** | Tốt | Đã chuẩn hóa tiếng Việt (`README.md`, `docs/`, `CONTRIBUTING.md`), có ADR trong `docs/decisions/`. Cần cập nhật `project-status.md` và tài liệu API/testing sau khi tích hợp. |

---

## 2. Lỗi, vấn đề kỹ thuật & thiếu sót phát hiện

### A. Dependency & Môi trường (Critical)
1. **`pyproject.toml` thiếu `pythonpath = ["src"]`:** Chạy `python -m pytest` từ root bị lỗi `ModuleNotFoundError: No module named 'logimind'` nếu không đặt `PYTHONPATH=src` hoặc cài editable.
2. **`pyproject.toml` thiếu dependency groups:** Thiếu `scipy` (cho `optimization`), `fastapi` & `uvicorn` (cho `backend`), và `httpx` (cho `TestClient` trong `dev`).
3. **Môi trường local chưa có `.venv`:** Python hệ thống (`/usr/bin/python3`) thiếu `scipy`, `fastapi`, `uvicorn` nên hiện tại các test thuật toán và backend không chạy được.

### B. Kiến trúc & Phụ thuộc (High)
1. **Phụ thuộc ngược từ `src/logimind/algorithms/optimizer.py` ra `scripts/validate_dataset.py`:** `optimizer.py` dùng `importlib.util.spec_from_file_location` để load `scripts/validate_dataset.py` từ thư mục `scripts/`. Điều này khiến package `logimind` phụ thuộc vào cấu trúc thư mục ngoài `src/`. (Cần giữ tương thích hoặc bọc an toàn, tránh làm gãy script TV2).
2. **Frontend hoàn toàn tách rời Backend:** `src/frontend/src/main.jsx` tự viết hàm `allocate()` giả lập thay vì gọi `/api/v1/datasets`, `/api/v1/allocations/run`, `/api/v1/allocations/compare`.
3. **File rỗng:** `src/logimind/backend/schemas.py` hiện đang 0 byte.
4. **Cấu hình CORS:** Chưa có `CORSMiddleware` trong `src/logimind/backend/main.py` — khi Frontend (Vite dev server ở port 5173) gọi Backend (port 8000) sẽ bị chặn CORS nếu không cấu hình CORS hoặc Vite proxy.

### C. Chất lượng & Kiểm thử (Medium)
1. **Frontend chưa có cấu trúc module, TypeScript, lint hay test.**
2. **Backend chưa có test cho inline `dataset` payload và `NO_SOLUTION_FOUND` / `TIME_LIMIT`** (đã được ghi nhận trong PR #17).
3. **Chưa có kiểm thử E2E** nối Frontend ↔ Backend ↔ Optimization ↔ SQLite.

---

## 3. Rủi ro khi tái cấu trúc

- **Không nên di chuyển `scripts/validate_dataset.py` hay `data/schema/` một cách mù quáng:** `TV3-UPDATE.md` và `tests/test_datasets.py` đang tham chiếu trực tiếp các đường dẫn này. Nếu di chuyển phải cập nhật toàn bộ đường dẫn hoặc giữ bản gốc.
- **Không thay đổi API contract `/api/v1/*`:** Backend TV5 vừa được merge ở PR #17 với contract tests; Frontend cần thích ứng với contract này.
