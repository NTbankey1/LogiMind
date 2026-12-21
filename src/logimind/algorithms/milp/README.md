# MILP

SciPy `scipy.optimize.milp` (HiGHS) — xem [ADR-005](../../../../docs/decisions/0005-use-scipy-highs-milp-solver.md)
(thay thế ADR-001 đề xuất PuLP). Biến nhị phân trên tập cặp hợp lệ E; tổng chi phí giao nguyên đơn,
giao đủ mỗi đơn cho đúng một kho, tồn kho từng SKU, công suất theo số đơn.
Gọi `optimize(dataset, "MILP", time_limit_seconds=30)`.
