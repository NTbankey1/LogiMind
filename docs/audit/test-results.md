# Test Results — LogiMind (2026-12-07, lịch sử)

> **Tài liệu lịch sử:** kết quả 86 test ngày 2026-12-07. Kết quả hiện hành (141 test) nằm tại [`reports/audit/TESTING_REPORT.md`](../../reports/audit/TESTING_REPORT.md).

- **Ngày chạy:** 2026-12-07
- **Môi trường:** Linux, Python 3.15.2 (`.venv`), Node.js + npm (`src/frontend`)
- **Nhánh:** `main` (`fe2238b` + các chỉnh sửa tích hợp local)

## 1. Python Test Suite (`pytest`)
- **Lệnh:** `.venv/bin/python -m pytest -q`
- **Kết quả:** `86 passed, 1 warning in 1.31s`
  - `tests/algorithms/` (23 tests: baseline, constraints, edge_cases, milp, objective): **23 passed**
  - `tests/test_backend_api.py` (3 contract tests): **3 passed**
  - `tests/test_datasets.py` (60 dataset/schema/validator/generator tests): **60 passed**

## 2. Static Checks (`ruff`)
- **Lệnh:** `.venv/bin/ruff check src tests`
- **Kết quả:** `48 errors` (chủ yếu là `I001` import sorting, `F401` unused/re-export trong `__init__.py`, `RUF059` trong test). Không có lỗi cú pháp hay lỗi runtime.

## 3. Frontend Build (`vite build`)
- **Lệnh:** `npm --prefix src/frontend run build`
- **Kết quả:** `✓ built in 2.41s` (`1993 modules transformed`, output `src/frontend/dist/`).

## 4. Optimization Benchmark
- **Lệnh:** `.venv/bin/python -m reports.optimization.benchmark`
- **Kết quả:** Exit code `0` (cập nhật `reports/optimization/benchmark_results.json` và `reports/optimization/benchmark.md`).
