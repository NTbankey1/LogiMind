# Chuẩn sử dụng dữ liệu — LogiMind

> **Trạng thái:** Chuẩn bắt buộc cho repository
> **Chủ sở hữu:** TV2 (Data & Test Dataset) — xem [`team-responsibilities.md`](team-responsibilities.md)
> **Đăng ký nguồn dữ liệu:** [`docs/data-sources.md`](data-sources.md)
> **Thông báo giấy phép bên thứ ba:** [`THIRD_PARTY_DATA_NOTICES.md`](../THIRD_PARTY_DATA_NOTICES.md)
> **Hợp đồng dữ liệu:** [`docs/data-dictionary.md`](data-dictionary.md)

Tài liệu này là chuẩn sử dụng dữ liệu chính thức của LogiMind: ai được dùng
dữ liệu nào, dùng trong phạm vi nào, phải ghi nguồn/giấy phép ra sao, và những
gì bị cấm. Chuẩn này **không thay đổi Policy A** hay bất kỳ quy tắc nghiệp vụ nào.

---

## 1. Phân loại dữ liệu và phạm vi sử dụng

| Nhóm dữ liệu | Vị trí | Bản chất | Giấy phép | Được dùng cho | Hạn chế chính |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Synthetic fixtures | `data/samples/*.json` | Tự sinh/viết tay, không phải dữ liệu thực | MIT của repository | Test, benchmark, demo học thuật | Phải ghi rõ là **synthetic**, không được trích dẫn như bằng chứng thực tế |
| Legacy demo | `data/legacy/benchmark_data.json` | Synthetic, không phải Policy A | MIT của repository | Demo `scripts/validate_orders.py` | Không dùng làm input cho solver/API Policy A |
| UCI Online Retail-derived | `data/real_world/real_online_retail_*.json` | Đơn/SKU/số lượng quan sát thực + phần derived/simulated/assumed có ghi chú | **CC BY 4.0** | Nghiên cứu, học thuật, thương mại, tái phân phối có attribution | Bắt buộc attribution + license + ghi rõ thay đổi |
| Olist-derived | `data/real_world/olist/real_olist_*.json` | Đơn/SKU/seller/freight quan sát thực + phần derived/simulated/assumed có ghi chú | **CC BY-NC-SA 4.0** | Nghiên cứu, học thuật, phi thương mại | **Không dùng thương mại** nếu chưa có đánh giá pháp lý; bắt buộc attribution, ShareAlike và ghi rõ thay đổi |
| Raw source files | `data/raw/uci_online_retail/`, `data/raw/olist_brazilian_ecommerce/` | Bản tải gốc | Theo giấy phép nguồn tương ứng | Kiểm chứng hash, tái tạo pipeline cục bộ | **Git-ignored**, không commit, không upload lên dịch vụ bên ngoài |

Giấy phép MIT của repository chỉ áp dụng cho code và fixture tự sinh của
LogiMind; nó **không** cấp phép lại dữ liệu bên thứ ba.

---

## 2. Quy tắc bắt buộc

### R1. Luôn ghi nguồn gốc
- Mọi dataset canonical thực-derived phải giữ `metadata.source`,
  `metadata.source_url`, `metadata.source_license`, `metadata.downloaded_at`,
  `metadata.data_period`, `metadata.transformation_version`,
  `metadata.field_provenance`, `metadata.assumptions`, `metadata.limitations`.
- Mọi báo cáo, slide, demo, README hoặc trang UI dùng dữ liệu thực-derived phải
  dẫn tới [`docs/data-sources.md`](data-sources.md) hoặc
  [`THIRD_PARTY_DATA_NOTICES.md`](../THIRD_PARTY_DATA_NOTICES.md).
- Dataset mới chỉ được thêm sau khi đăng ký nguồn, URL, giấy phép, hash raw và
  cách chọn subset trong `docs/data-sources.md` và `data/README.md`.

### R2. Phân biệt observed / derived / simulated / assumed
- `observed`: lấy từ nguồn sau cleaning/filter, không bịa giá trị.
- `derived`: tính bằng công thức/ánh xạ có tài liệu.
- `simulated`: sinh bằng seed đã ghi.
- `assumed`: giả định cấu trúc để thỏa schema Policy A.
- Không được gọi fixture synthetic là "dữ liệu thực", không được gọi chi phí
  proxy là "chi phí vận chuyển thực", không được gọi seller Olist là "kho Olist".

### R3. Không tuyên bố quá bằng chứng
- Không tuyên bố "MILP tiết kiệm X% chi phí thực" từ dữ liệu derived/simulated.
- Chỉ tính % cải thiện khi cả Baseline và MILP đều có nghiệm đầy đủ và chi phí
  Baseline dương; nếu một thuật toán không có nghiệm đầy đủ thì ghi `—`.
- Nêu rõ giới hạn: UCI không có kho/tồn kho/năng lực/freight; Olist không có
  tồn kho/năng lực kho, seller chỉ là proxy, đơn nhiều seller bị loại theo Policy A.

### R4. Quyền riêng tư và PII
- Không xuất `CustomerID` (UCI) hoặc `customer_id`, `customer_unique_id`,
  mã bưu chính, thành phố khách hàng (Olist) vào file canonical, log, báo cáo
  hay artifact được commit.
- Chỉ được dùng mã bang/thành phố ở mức thô khi thực sự cần cho mô hình chi phí
  derived, và phải ghi trong `limitations`.
- Không đưa dữ liệu cá nhân hoặc dữ liệu có bản quyền/hạn chế lên dịch vụ công
  cộng, LLM bên ngoài hoặc kênh chia sẻ không được phép.

### R5. Raw files chỉ ở local
- `data/raw/` là khu vực local, đã được `.gitignore` bỏ qua. Không commit,
  không đính kèm raw archive/CSV vào PR, release hay báo cáo.
- Có thể tái tải theo hướng dẫn trong raw manifest nếu cần; phải kiểm tra SHA-256
  trước khi chạy transformation.

### R6. Ghi công (attribution) và thay đổi (modifications)
- Bắt buộc giữ nguyên attribution gốc và nêu rõ đã thay đổi gì (cleaning, lọc
  subset, ánh xạ schema, tạo scenario derived/simulated).
- Dùng đúng mẫu ghi công ở Mục 3. Không ám chỉ tác giả/nguồn gốc chứng thực
  hoặc bảo trợ cho LogiMind.

### R7. Giấy phép riêng cho từng nguồn
- **UCI Online Retail — CC BY 4.0:** được phép chia sẻ và biến đổi cho cả mục
  đích thương mại lẫn phi thương mại nếu có attribution, dẫn link giấy phép và
  ghi rõ thay đổi.
- **Olist — CC BY-NC-SA 4.0:** chỉ dùng **phi thương mại**; sản phẩm biến đổi
  phải giữ cùng giấy phép CC BY-NC-SA 4.0 và ghi rõ thay đổi. Trước khi dùng
  cho demo thương mại, sản phẩm thương mại hoặc tích hợp khách hàng, phải có
  đánh giá pháp lý/approval của người có thẩm quyền — không tự coi là được phép.
- File canonical thực-derived trong repo giữ giấy phép của nguồn tương ứng;
  không trộn Olist-derived vào một gói được gắn nhãn MIT.

### R8. Không thay đổi Policy A bằng đường dữ liệu
- Không thêm field Policy B (split penalty, unassigned penalty, daily capacity,
  destination zone…) hoặc đổi ngữ nghĩa dữ liệu để né ràng buộc Policy A.
- Nếu dữ liệu thực không biểu diễn được Policy A (ví dụ đơn nhiều seller), phải
  loại khỏi subset kèm lý do, hoặc dừng và báo để có quyết định nghiệp vụ/ADR mới.

### R9. Không bịa hoặc làm đẹp dữ liệu/kết quả
- Không tạo hash, số liệu, kết quả test hoặc nguồn dữ liệu không tồn tại.
- Không chỉnh sửa dataset canonical bằng tay nếu không cập nhật pipeline,
  manifest, provenance và test tương ứng.
- Không xóa/che giấu lỗi kiểm chứng hoặc giới hạn nguồn dữ liệu.

### R10. Trích dẫn trong báo cáo và UI
- Trong báo cáo/kết quả, ghi tối thiểu: tên dataset, nguồn, giấy phép, loại
  scenario và ghi chú observed/derived/simulated/assumed.
- Trên UI/demo, khi hiển thị dữ liệu thực-derived phải có nhãn nguồn hoặc liên
  kết tới trang thông tin nguồn; không hiển thị như dữ liệu công ty thật.

---

## 3. Mẫu ghi công bắt buộc

### UCI Online Retail (CC BY 4.0)

> Chen, D. (2015). *Online Retail* [Dataset]. UCI Machine Learning Repository.
> https://doi.org/10.24432/C5BW33. Giấy phép: CC BY 4.0
> (https://creativecommons.org/licenses/by/4.0/). LogiMind đã làm sạch, lọc
> subset tháng 11/2011, ánh xạ sang schema Policy A và tạo các scenario
> derived/simulated/assumed có ghi chú; các thay đổi này không do tác giả/nguồn
> gốc thực hiện và không hàm ý nguồn gốc chứng thực LogiMind.

### Olist Brazilian E-Commerce (CC BY-NC-SA 4.0)

> Brazilian E-Commerce Public Dataset by Olist
> (https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), truy cập qua
> mirror công khai `aviahYadler/Olist_Ecommerce_Dataset` trên Hugging Face.
> Giấy phép: CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/).
> LogiMind đã làm sạch, lọc subset đơn một seller, ánh xạ seller thành
> fulfillment-node proxy và tạo các scenario derived/simulated/assumed có ghi
> chú. Các file phái sinh giữ giấy phép CC BY-NC-SA 4.0, chỉ dùng phi thương
> mại, không hàm ý nguồn gốc chứng thực LogiMind.

---

## 4. Checklist trước khi commit / công bố / demo

- [ ] Đã xác định đúng nguồn và giấy phép của từng file dữ liệu.
- [ ] Dataset thực-derived có đủ metadata provenance và `field_provenance`.
- [ ] Không có PII/khách hàng trong file, log, báo cáo, screenshot.
- [ ] Raw files không nằm trong `git status` (chỉ tồn tại local dưới `data/raw/`).
- [ ] Báo cáo/README không gọi dữ liệu synthetic/derived là dữ liệu thực.
- [ ] Có attribution đúng mẫu khi trích dẫn hoặc tái phân phối.
- [ ] Với Olist: xác nhận mục đích phi thương mại; nếu thương mại phải có
  đánh giá pháp lý trước.
- [ ] Đã chạy validator và test provenance:
  `python -m pytest tests/real_world/ -q`, sau đó:
  `python scripts/validate_dataset.py data/samples/`;
  `python scripts/validate_dataset.py data/real_world/`;
  `python scripts/validate_dataset.py data/real_world/olist/`.

---

## 5. Hành vi bị cấm

- Commit raw dataset, archive tải về, database chứa dữ liệu khách hàng.
- Upload dữ liệu Olist/UCI/raw lên dịch vụ công cộng hoặc công cụ bên thứ ba
  khi không được phép.
- Xóa attribution, đổi giấy phép Olist-derived sang MIT/nhãn khác, hoặc bán/
  tích hợp Olist-derived vào sản phẩm thương mại khi chưa được phê duyệt.
- Gọi seller Olist là "kho", gọi chi phí proxy là "chi phí thực", hoặc tuyên bố
  tiết kiệm chi phí thực từ scenario derived/simulated.
- Tạo dữ liệu giả mạo ghi nguồn là UCI/Olist hoặc sửa hash cho khớp.
- Dùng dữ liệu chứa PII trong test fixture, log, báo cáo, commit.

---

## 6. Kiểm chứng tự động

Các quy tắc được kiểm tra trong `tests/real_world/test_data_usage_policy.py`:

- Mọi canonical dataset thực-derived có đủ metadata nguồn/giấy phép/provenance,
  đúng giấy phép theo nguồn và không chứa khóa PII khách hàng.
- Tài liệu chuẩn sử dụng, thông báo giấy phép bên thứ ba và raw manifest chứa
  đủ attribution/giấy phép bắt buộc.
- `data/raw/` không có file nào được Git theo dõi.

Nếu thêm nguồn dữ liệu mới, cập nhật đồng thời:
`docs/data-sources.md`, `THIRD_PARTY_DATA_NOTICES.md`, `data/README.md`,
validator/test và báo cáo liên quan.
