# LogiMind Frontend

Ứng dụng React + Vite (JavaScript/JSX) cho hệ thống phân bổ đơn hàng đa kho LogiMind.
Frontend gọi Backend API thật theo [`docs/api-contract.md`](../../docs/api-contract.md);
không còn dữ liệu hay thuật toán giả lập hardcoded.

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
PYTHONPATH=src uvicorn logimind.backend.main:app --host 127.0.0.1 --port 8010
LOGIMIND_BACKEND_URL=http://127.0.0.1:8010 npm --prefix src/frontend run dev
```

Có thể đặt `VITE_API_BASE_URL` để gọi API qua origin/prefix khác.

## Chức năng

- **Dashboard:** thống kê đơn/kho/SKU, trạng thái phân bổ gần nhất, biểu đồ năng lực kho.
- **Quản lý kho:** danh sách kho, `capacity_orders`, tồn kho theo SKU.
- **Đơn hàng:** danh sách đơn, tìm kiếm theo mã đơn, nhu cầu SKU và số tuyến khả dụng.
- **Tối ưu phân bổ:** chọn dataset, chọn `So sánh Baseline + MILP`, `Chỉ MILP` hoặc
  `Chỉ Baseline`; hiển thị trạng thái, lý do kết thúc, chi phí, tỷ lệ phân bổ, bảng
  so sánh và chi tiết phân bổ một kho cho mỗi đơn; có loading/error/empty states.
- **Báo cáo:** bảng so sánh Baseline/MILP của lần chạy gần nhất.
- **Lịch sử:** đọc lịch sử run từ SQLite qua `GET /api/v1/runs` (có nút tải lại).

## Build và kiểm tra

```bash
npm --prefix src/frontend run build
```

## Giới hạn đã biết

- Chưa có TypeScript, unit test component hay E2E trình duyệt tự động.
- Bundle build vượt 500 kB (cảnh báo của Vite; có thể code-split sau).
