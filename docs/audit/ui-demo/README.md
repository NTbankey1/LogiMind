# UI Demo — LogiMind Frontend

Bộ ảnh chụp và video demo giao diện, thực hiện ngày 2026-12-07 bằng Playwright
trên ứng dụng đang chạy thật:

- Frontend: `http://127.0.0.1:5173` (Vite dev server)
- Backend: `http://127.0.0.1:8010` (FastAPI; cổng 8000 đang bị dịch vụ khác chiếm trên máy kiểm thử)
- Dataset: `sample-medium` (20 đơn / 4 kho) và `sample-infeasible`

## Nội dung

| Tệp | Mô tả |
| :--- | :--- |
| [demo.mp4](demo.mp4) | Video toàn bộ luồng (27 giây) |
| [index.html](index.html) | Trang xem tất cả ảnh và video (mở trực tiếp bằng trình duyệt) |
| `01-dashboard.png` … `12-mobile-dashboard.png` | Ảnh từng màn hình, desktop 1440×900 và mobile 390×844 |
| [ui-check-report.json](ui-check-report.json) | Báo cáo kiểm tra tự động: kích thước, tràn layout, console/HTTP error |

## Kết quả kiểm tra

- Không có console error, page error hay request thất bại.
- Mọi trang ở desktop 1440×900 có `scrollWidth == innerWidth`.
- Mobile 390×844 không còn tràn ngang sau khi sửa topbar (PR #20).
- `sample-medium`: Baseline FEASIBLE 192.82 so với MILP OPTIMAL 172.14 (−10.7%), 20/20 đơn.
- `sample-infeasible`: Baseline `NO_SOLUTION_FOUND`, MILP `INFEASIBLE`, chi phí hiển thị "—".

## Tái lập

```bash
# Backend
PYTHONPATH=src uvicorn logimind.backend.main:app --host 127.0.0.1 --port 8010

# Frontend (trỏ API về backend)
VITE_API_BASE_URL=http://127.0.0.1:8010/api/v1 \
  npm --prefix src/frontend run dev -- --host 127.0.0.1 --port 5173
```

Sau đó chạy kịch bản kiểm tra Playwright đã dùng để tạo báo cáo (không lưu trong repo).
