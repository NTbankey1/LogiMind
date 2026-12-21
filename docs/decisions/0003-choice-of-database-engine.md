# ADR-003: Lựa chọn cơ sở dữ liệu lưu trữ cục bộ

## Trạng thái

ACCEPTED (2026-12-21) — triển khai thực tế trong `src/logimind/backend/db.py`.

> **Ghi chú cập nhật:** quyết định ban đầu đề xuất SQLite với ORM SQLAlchemy/SQLModel. Implementation thực tế dùng **module chuẩn `sqlite3` trực tiếp**, không có SQLAlchemy/SQLModel. File mặc định là `data/logimind_backend.sqlite3` (đổi bằng `LOGIMIND_DB_PATH`), được `.gitignore` bỏ qua. Schema gồm `schema_migrations` (version 1), `datasets`, `allocation_runs`, `allocation_results` với foreign key `ON DELETE CASCADE`, unique index `(run_id, order_id)`, CHECK `shipping_cost >= 0` và các index truy vấn lịch sử; mỗi thao tác dùng connection ngắn hạn, commit/rollback rõ ràng và đóng connection.

## Bối cảnh

TV5 cần lưu bộ dữ liệu benchmark, cấu hình kho và lịch sử các lần chạy phân bổ. Cơ sở dữ liệu phải dễ chạy cục bộ trên laptop của cả 6 thành viên, không cần quản trị server cơ sở dữ liệu riêng.

## Các phương án đã xem xét

1. **SQLite:**
   - *Ưu điểm:* Không cần cấu hình, lưu dạng file, tích hợp sẵn trong Python (`sqlite3`); không cần Docker hay dịch vụ cơ sở dữ liệu bên ngoài; nhẹ và hoàn toàn tất định.
   - *Nhược điểm:* Thông lượng ghi đồng thời hạn chế (không phải vấn đề với demo/đánh giá một người dùng).
2. **PostgreSQL:**
   - *Ưu điểm:* Đầy đủ tính năng cơ sở dữ liệu quan hệ cấp doanh nghiệp.
   - *Nhược điểm:* Cần cài dịch vụ PostgreSQL hoặc container Docker trên toàn bộ laptop của nhóm, tăng rào cản cài đặt.
3. **Mock trong bộ nhớ / file JSON:**
   - *Ưu điểm:* Cài đặt đơn giản nhất.
   - *Nhược điểm:* Không có khả năng truy vấn, toàn vẹn tham chiếu và cấu trúc quan hệ.

## Quyết định

Chọn **SQLite** làm engine lưu trữ cục bộ, dùng trực tiếp `sqlite3` chuẩn của Python (không ORM) để giữ dependency tối thiểu và kiểm soát SQL/transaction rõ ràng.

## Hệ quả

- **Tích cực:** Sẵn dùng trên mọi hệ điều hành; một file cơ sở dữ liệu duy nhất (`data/logimind_backend.sqlite3`, đã được `.gitignore` bỏ qua); không thêm dependency ORM.
- **Tiêu cực / Rủi ro:** Không có ORM/migration framework; thay đổi schema phải viết SQL idempotent trong `db.py`. Chuyển sang PostgreSQL production sẽ cần lớp truy cập mới.
