# Thư mục mã nguồn: `src/`

Chứa package Python ứng dụng và ứng dụng frontend riêng.

## Cấu trúc thực tế

```text
src/
├── logimind/
│   ├── algorithms/        # TV3: greedy baseline, MILP SciPy/HiGHS, adapter optimize()
│   └── backend/           # TV5: FastAPI, services, cấu hình, SQLite (sqlite3 trực tiếp)
└── frontend/              # TV4: React + Vite SPA gọi API thật
```

Package `logimind.data/` chưa được tạo; công cụ dữ liệu canonical của TV2 nằm tại
`scripts/` và `data/`. Prototype cũ được giữ ngoài thư mục này tại
[`scripts/validate_orders.py`](../scripts/validate_orders.py).

## Quy tắc triển khai

1. Chỉ tạo module khi có code thật; không thêm service giả.
2. Dependency khai báo trong `pyproject.toml` với các extra `data`, `optimization`,
   `backend`, `dev`.
3. Import dùng gốc `logimind` (ví dụ `from logimind.algorithms import optimize`).
4. Hợp đồng dữ liệu/API theo [`docs/data-dictionary.md`](../docs/data-dictionary.md)
   và [`docs/api-contract.md`](../docs/api-contract.md).
5. Thuật toán tất định; baseline phá hòa theo `(shipping_cost, warehouse_id)`.
6. Thêm test tương ứng trong `tests/` cùng Pull Request.

## Trạng thái hiện tại

Đã triển khai `src/logimind/algorithms/`, `src/logimind/backend/` và
`src/frontend/`. Xem [`docs/architecture.md`](../docs/architecture.md) và báo cáo
audit tại [`reports/audit/`](../reports/audit/).
