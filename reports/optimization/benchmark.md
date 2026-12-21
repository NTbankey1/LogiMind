# Benchmark TV2 – Policy A

3 lần chạy mỗi thuật toán, trung vị thời gian (giây); SciPy/HiGHS, giới hạn 30 giây. Không có nghiệm đầy đủ: chi phí null, số đơn công bố bằng 0; không tính gán tạm. Gap là tỷ lệ của HiGHS.

| Dataset | Algorithm | Status | Cost | Assigned | Unassigned | Seconds | Gap |
|---|---|---|---:|---:|---:|---:|---:|
| edge_equal_costs.json | BASELINE | FEASIBLE | 12.0 | 2 | 0 | 1.2598000466823578e-05 | None |
| edge_equal_costs.json | MILP | OPTIMAL | 12.0 | 2 | 0 | 0.0010306279982614797 | 0.0 |
| edge_infeasible_stock.json | BASELINE | NO_SOLUTION_FOUND | None | 0 | 1 | 5.6110002333298326e-06 | None |
| edge_infeasible_stock.json | MILP | INFEASIBLE | None | 0 | 1 | 4.660996637539938e-06 | None |
| edge_tight_capacity.json | BASELINE | FEASIBLE | 16.0 | 3 | 0 | 1.3897999451728538e-05 | None |
| edge_tight_capacity.json | MILP | OPTIMAL | 16.0 | 3 | 0 | 0.0008792070002527907 | 0.0 |
| edge_tight_inventory.json | BASELINE | FEASIBLE | 9.0 | 2 | 0 | 1.0230000043520704e-05 | None |
| edge_tight_inventory.json | MILP | OPTIMAL | 9.0 | 2 | 0 | 0.0007994919978955295 | 0.0 |
| edge_unavailable_route.json | BASELINE | FEASIBLE | 10.5 | 2 | 0 | 9.641000360716134e-06 | None |
| edge_unavailable_route.json | MILP | OPTIMAL | 10.5 | 2 | 0 | 0.0007942049996927381 | 0.0 |
| edge_zero_stock.json | BASELINE | FEASIBLE | 11.0 | 2 | 0 | 1.1633997928583995e-05 | None |
| edge_zero_stock.json | MILP | OPTIMAL | 11.0 | 2 | 0 | 0.000821968998934608 | 0.0 |
| sample_infeasible.json | BASELINE | NO_SOLUTION_FOUND | None | 0 | 3 | 1.138500010711141e-05 | None |
| sample_infeasible.json | MILP | INFEASIBLE | None | 0 | 3 | 0.0007956750014272984 | None |
| sample_large.json | BASELINE | NO_SOLUTION_FOUND | None | 0 | 60 | 0.0004679810008383356 | None |
| sample_large.json | MILP | OPTIMAL | 406.02 | 60 | 0 | 0.07926834899990354 | 0.0 |
| sample_medium.json | BASELINE | FEASIBLE | 192.82 | 20 | 0 | 0.00010784000187413767 | None |
| sample_medium.json | MILP | OPTIMAL | 172.14000000000001 | 20 | 0 | 0.009743514998262981 | 0.0 |
| sample_small.json | BASELINE | FEASIBLE | 12.0 | 3 | 0 | 1.3884000509278849e-05 | None |
| sample_small.json | MILP | OPTIMAL | 12.0 | 3 | 0 | 0.0010435680014779791 | 0.0 |

sample_medium: MILP giảm chi phí so với Baseline; sample_large: Baseline không tìm được nghiệm đầy đủ, không tính % giảm. Không so sánh chi phí khi thiếu nghiệm.
