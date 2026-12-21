# LogiMind Frontend

Ứng dụng **React 19 + Vite 6 + Tailwind CSS 4 + TypeScript (strict)** cho hệ thống phân
bổ đơn hàng đa kho LogiMind. Frontend gọi Backend FastAPI thật theo
[`docs/api-contract.md`](../../docs/api-contract.md); dữ liệu, solver và lịch sử đều
lấy từ backend/SQLite, không có thuật toán giả lập hardcoded.

## Chạy local

1. Cài Node.js 20+ và npm.
2. Từ thư mục gốc repository:

```bash
npm --prefix src/frontend install
npm --prefix src/frontend run dev
```

3. Mở URL Vite hiển thị (mặc định `http://localhost:5173`).

Backend mặc định được Vite proxy `/api` tới `http://127.0.0.1:8000`. Khi cổng 8000
đã được dịch vụ khác chiếm, đặt biến môi trường cho Vite config:

```bash
PYTHONPATH=src .venv/bin/uvicorn logimind.backend.main:app --host 127.0.0.1 --port 8010
LOGIMIND_BACKEND_URL=http://127.0.0.1:8010 npm --prefix src/frontend run dev
```

Có thể đặt `VITE_API_BASE_URL` để gọi API qua origin/prefix khác.

## Chức năng

- **Dashboard:** tổng quan vận hành, provenance dữ liệu (nguồn, giấy phép, loại),
  sơ đồ luồng phân bổ, không gian chi phí, bảng phân tích và so sánh nhanh.
- **Quản lý kho / Đơn hàng:** danh sách kho, `capacity_orders`, tồn kho theo SKU,
  đơn hàng và tuyến khả dụng.
- **Tối ưu phân bổ:** chọn trong 18 dataset chuẩn (10 synthetic + 4 UCI + 4 Olist),
  chạy `So sánh Baseline + MILP`, `Chỉ MILP` hoặc `Chỉ Baseline`; xem trạng thái,
  chi phí, phân bổ một kho cho mỗi đơn, kiểm chứng Policy A và panel vô nghiệm.
- **Mô phỏng What-If:** thay đổi capacity/tắt kho và so sánh phương án trước/sau
  qua `POST /api/v1/allocations/simulate`.
- **Báo cáo:** bảng benchmark Baseline/MILP, chạy toàn bộ dataset
  (`POST /api/v1/benchmarks/run-all`) và xuất CSV.
- **Lịch sử:** đọc lịch sử run từ SQLite qua `GET /api/v1/runs`, lọc thuật toán,
  so sánh các run và xuất CSV.

Chi phí được định dạng theo tiền tệ của dataset (VND `₫`, GBP `£`, BRL `R$`).

## Cấu trúc TypeScript

- `src/App.tsx`: shell, điều hướng, tải dataset/provenance/tiền tệ.
- `src/api.ts`: typed API client + `ApiError` cho toàn bộ endpoint `/api/v1`.
- `src/types.ts`: shared interfaces cho dataset/run/compare/history/What-If.
- `src/pages/`: `DashboardPage`, `WarehousesPage`, `OrdersPage`, `OptimizationPage`,
  `ReportsPage`, `HistoryPage`.
- `src/components/`: `DatasetSelector`, `NetworkFlowMap`, `CostMatrixHeatmap`,
  `CostTopologyMap`, `InventoryHeatmap`, `VisualAnalytics`, `AllocationReplay`,
  `InfeasibilityPanel`, `PolicyVerificationCard`, `WhatIfSimulator`, `ui.tsx`.
- `src/utils/format.ts`: định dạng số/tiền tệ/thời gian, provenance, CSV.
- Tests: `src/App.test.tsx`, `src/api.test.ts`, `src/utils/format.test.ts`
  (Vitest + React Testing Library); `e2e/app.spec.js`, `e2e/real-world.spec.js`,
  `e2e/run-e2e.mjs` (Playwright với backend thật + SQLite tạm).

## Kiểm tra

```bash
npm --prefix src/frontend run typecheck
npm --prefix src/frontend run test:coverage
npm --prefix src/frontend run build
npm --prefix src/frontend run test:e2e
npm --prefix src/frontend run demo:capture
```

- `typecheck`: `tsc --noEmit` với `strict`.
- `test:coverage`: Vitest + jsdom; 13 test; coverage gate 80% statements / 75%
  branches / 70% functions / 80% lines (đo hiện tại 85,3/82/73,52/86,72%).
- `build`: chạy `tsc --noEmit` trước `vite build`; Vite tách chunk `charts`,
  `react-vendor`, `vendor`, `icons` (chunk lớn nhất ~446,55 kB, không cảnh báo >500 kB).
- `test:e2e` dùng Playwright (`@playwright/test`) và runner `e2e/run-e2e.mjs`:
  runner tìm cổng trống, khởi động Uvicorn + Vite với SQLite tạm, chờ
  `/api/v1/health/ready`, chạy 11 test trình duyệt (synthetic + real-world) rồi dọn
  process và database tạm. Cần cài Chromium một lần:
  `npx --prefix src/frontend playwright install chromium`.
- `demo:capture` dùng `e2e/capture-demo.mjs`: tự khởi động backend + Vite với SQLite tạm,
  chụp 22 ảnh desktop/mobile, quay video, tạo `ui-check-report.json`, `README.md`,
  `index.html` và thay thế `docs/audit/ui-demo/`.

## Giới hạn đã biết

- Playwright hiện chỉ chạy Chromium; chưa có kiểm thử mobile/responsive/accessibility tự động.
- Frontend chưa có xử lý xác thực/rate limit (backend hiện chưa triển khai).
