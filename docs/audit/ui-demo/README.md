# UI Demo — LogiMind Frontend

Bộ ảnh chụp và video demo giao diện mới, được tạo tự động ngày **2026-12-21** bằng Playwright trên ứng dụng đang chạy thật.

- Frontend: Vite dev server + React 19 + Tailwind CSS 4 + TypeScript strict
- Backend: FastAPI + SQLite tạm, seed đủ **18 dataset** (10 synthetic + 4 UCI + 4 Olist)
- Desktop viewport: **1440×900**; mobile viewport: **390×844**
- Tái lập bằng một lệnh: `npm --prefix src/frontend run demo:capture`

## Tệp chính

| Tệp | Mô tả |
| :--- | :--- |
| [demo.mp4](demo.mp4) | Video toàn bộ luồng desktop (~26.8 giây) |
| [index.html](index.html) | Gallery HTML có lightbox xem ảnh phóng to (mở trực tiếp bằng trình duyệt) |
| `01-dashboard.png` … `20-infeasible-comparison.png` | 20 ảnh desktop 1440×900 |
| `21-mobile-dashboard.png`, `22-mobile-optimize.png` | 2 ảnh mobile 390×844 |
| [ui-check-report.json](ui-check-report.json) | Báo cáo kiểm tra tự động: kích thước, tràn layout, console/page/HTTP error |

## Danh mục ảnh

### Tổng quan & dữ liệu

- `01-dashboard.png` — **Dashboard mặc định**: Dataset synthetic `sample-medium`, provenance rõ nguồn (Synthetic repository fixture · MIT License), KPI vận hành và bản đồ luồng phân bổ.
- `02-warehouses.png` — **Quản lý kho**: Danh sách kho, `capacity_orders`, tồn kho theo SKU và mức sử dụng năng lực.
- `03-orders.png` — **Đơn hàng**: Danh sách đơn, nhu cầu SKU và các tuyến vận chuyển khả dụng theo Policy A.

### Tối ưu & phân tích

- `04-optimize-before.png` — **Tối ưu phân bổ — trạng thái ban đầu**: Chọn `So sánh Baseline + MILP`, giới hạn thời gian và bắt đầu chạy trên `sample-medium`.
- `05-optimize-result.png` — **Kết quả `sample-medium`**: Baseline `FEASIBLE` 192,82 ₫ so với MILP `OPTIMAL` 172,14 ₫ (−10,7%), phân bổ đủ 20/20 đơn.
- `06-allocations-table.png` — **Bảng phân bổ chi tiết**: Mỗi đơn được gán đúng một kho; có bộ lọc theo mã đơn/kho để đối chiếu kết quả MILP.
- `07-policy-verification.png` — **Kiểm định Policy A**: Tab xác minh ràng buộc: không split, đủ tồn kho theo SKU, năng lực tính theo đơn hàng.
- `08-whatif-infeasible.png` — **What-If — dự báo vô nghiệm**: Tạm ngưng `WH-01` trên `sample-medium` làm tổng năng lực còn 19/20 đơn → UI cảnh báo dự báo vô nghiệm.
- `09-whatif-feasible.png` — **What-If — phương án khả thi**: Trên `sample-large`, tạm ngưng `WH-07` (năng lực còn 70/60 đơn); MILP tính lại phương án, chi phí và các đơn cần điều hướng.

### Dữ liệu thực tế

- `10-realworld-olist-dashboard.png` — **Olist — Dashboard provenance**: Dataset `real_olist_derived` hiển thị nguồn Olist, CC BY-NC-SA 4.0, loại Real-world-derived và tiền tệ BRL.
- `11-realworld-olist-result.png` — **Olist — kết quả tối ưu (BRL)**: Baseline `NO_SOLUTION_FOUND` so với MILP `OPTIMAL` 2.371,20 R$ cho 120/120 đơn.
- `12-realworld-uci-gbp.png` — **UCI Online Retail — kết quả (GBP)**: Dataset `real_online_retail_derived` (CC BY 4.0): MILP `OPTIMAL` 1.602,75 £, hiển thị đúng ký hiệu GBP.

### Báo cáo & lịch sử

- `13-reports-overview.png` — **Báo cáo tổng hợp**: Biểu đồ chi phí, tỷ lệ đáp ứng, mức sử dụng kho và nút xuất CSV (UTF-8).
- `14-benchmark-suite.png` — **Benchmark Suite 18 dataset**: Chạy đủ 36 lượt giải (Baseline + MILP) và hiển thị đúng tiền tệ từng dataset: `₫`, `R$`, `£`.
- `15-history.png` — **Lịch sử thí nghiệm**: Các run được lưu trong SQLite, có biểu đồ chi phí, bộ lọc/sắp xếp và so sánh nhiều thí nghiệm.
- `16-history-olist-brl.png` — **Lịch sử lọc theo Olist**: Lọc riêng `real_olist_derived`; chi phí lịch sử vẫn giữ đúng đơn vị BRL thay vì bị đổi theo dataset đang chọn.
- `17-error-state.png` — **Xử lý lỗi backend**: Khi backend tạm ngắt, UI hiển thị trạng thái lỗi rõ ràng kèm nút `Thử lại` thay vì màn hình trắng.
- `18-error-recovered.png` — **Phục hồi sau khi bấm Thử lại**: Backend hoạt động trở lại; nút `Thử lại` tải lại dữ liệu và khôi phục Dashboard bình thường.

### Trường hợp vô nghiệm

- `19-optimize-infeasible.png` — **Vô nghiệm — `edge-infeasible-stock`**: MILP kết luận `INFEASIBLE`, Baseline chỉ báo `NO_SOLUTION_FOUND`; panel phân tích nguyên nhân được hiển thị.
- `20-infeasible-comparison.png` — **Đối chiếu Baseline vs MILP**: Bảng so sánh trạng thái, số đơn phân bổ, thời gian giải và lý do kết thúc cho bài toán vô nghiệm.

### Mobile (390×844)

- `21-mobile-dashboard.png` — **Mobile — Dashboard**: Giao diện responsive trên viewport 390×844, không tràn ngang.

### Mobile — Tối ưu

- `22-mobile-optimize.png` — **Mobile — Tối ưu phân bổ**: Mở menu điều hướng, chạy so sánh Baseline + MILP và xem kết quả trên mobile.

## Kết quả kiểm tra tự động

- **0** lỗi tổng hợp (console, page, request, HTTP, tràn ngang).
- Đã kiểm tra **22** trạng thái màn hình; không có tràn ngang (scrollWidth <= innerWidth).
- `sample-medium`: Baseline `FEASIBLE` 192,82 ₫ so với MILP `OPTIMAL` 172,14 ₫ (−10,7%), 20/20 đơn.
- `real_olist_derived`: Baseline `NO_SOLUTION_FOUND`, MILP `OPTIMAL` 2.371,20 R$, 120/120 đơn, provenance Olist + CC BY-NC-SA 4.0.
- `real_online_retail_derived`: MILP `OPTIMAL` 1.602,75 £, provenance UCI + CC BY 4.0.
- Benchmark Suite: chạy đủ **18 dataset / 36 lượt giải**, hiển thị đúng `₫`/`R$`/`£`.
- What-If: tạm ngưng `WH-01` trên `sample-medium` → dự báo vô nghiệm; tạm ngưng `WH-07` trên `sample-large` → có phương án khả thi và danh sách đơn điều hướng.
- Kịch bản lỗi: ngắt backend → UI hiện lỗi + nút `Thử lại`; bật lại backend → bấm `Thử lại` phục hồi bình thường.

## Tái lập

```bash
npm --prefix src/frontend run demo:capture
```

Script tự động:

1. Tìm cổng trống, khởi động Uvicorn với SQLite tạm và Vite dev server.
2. Mở Chromium (Playwright), thao tác các luồng synthetic/real-world/What-If/lỗi/infeasible/mobile, quay video và chụp ảnh.
3. Chuyển video sang MP4 bằng `ffmpeg` (nếu có), tạo `ui-check-report.json`, `README.md`, `index.html` và thay thế thư mục `docs/audit/ui-demo`.
4. Dừng server và dọn SQLite/thư mục tạm.

> Bộ ảnh cũ ngày 2026-12-07 đã được thay thế hoàn toàn bởi bộ ảnh giao diện mới này.
