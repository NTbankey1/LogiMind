# Benchmark TV2 – Policy A

3 lần chạy mỗi thuật toán, trung vị thời gian (giây); SciPy/HiGHS, giới hạn 30 giây. Không có nghiệm đầy đủ: chi phí null, số đơn công bố bằng 0; không tính gán tạm. Gap là tỷ lệ của HiGHS.

| Dataset | Algorithm | Status | Cost | Assigned | Unassigned | Seconds | Gap |
|---|---|---|---:|---:|---:|---:|---:|
| edge_equal_costs.json | BASELINE | FEASIBLE | 12.0 | 2 | 0 | 2.2298000203591073e-05 | None |
| edge_equal_costs.json | MILP | OPTIMAL | 12.0 | 2 | 0 | 0.0014352959997268044 | 0.0 |
| edge_infeasible_stock.json | BASELINE | NO_SOLUTION_FOUND | None | 0 | 1 | 6.9839998104725964e-06 | None |
| edge_infeasible_stock.json | MILP | INFEASIBLE | None | 0 | 1 | 6.344999746943358e-06 | None |
| edge_tight_capacity.json | BASELINE | FEASIBLE | 16.0 | 3 | 0 | 1.556899997012806e-05 | None |
| edge_tight_capacity.json | MILP | OPTIMAL | 16.0 | 3 | 0 | 0.0011139739999634912 | 0.0 |
| edge_tight_inventory.json | BASELINE | FEASIBLE | 9.0 | 2 | 0 | 1.2414000138960546e-05 | None |
| edge_tight_inventory.json | MILP | OPTIMAL | 9.0 | 2 | 0 | 0.0009720630000629171 | 0.0 |
| edge_unavailable_route.json | BASELINE | FEASIBLE | 10.5 | 2 | 0 | 1.2216999948577723e-05 | None |
| edge_unavailable_route.json | MILP | OPTIMAL | 10.5 | 2 | 0 | 0.0008705390000613988 | 0.0 |
| edge_zero_stock.json | BASELINE | FEASIBLE | 11.0 | 2 | 0 | 1.1669999821606325e-05 | None |
| edge_zero_stock.json | MILP | OPTIMAL | 11.0 | 2 | 0 | 0.0009156159999292868 | 0.0 |
| sample_infeasible.json | BASELINE | NO_SOLUTION_FOUND | None | 0 | 3 | 1.3557999864133308e-05 | None |
| sample_infeasible.json | MILP | INFEASIBLE | None | 0 | 3 | 0.0008177639997484221 | None |
| sample_large.json | BASELINE | NO_SOLUTION_FOUND | None | 0 | 60 | 0.0005277289997138723 | None |
| sample_large.json | MILP | OPTIMAL | 406.02 | 60 | 0 | 0.07268024999984846 | 0.0 |
| sample_medium.json | BASELINE | FEASIBLE | 192.82 | 20 | 0 | 0.00011292499993942329 | None |
| sample_medium.json | MILP | OPTIMAL | 172.14000000000001 | 20 | 0 | 0.008740112999930716 | 0.0 |
| sample_small.json | BASELINE | FEASIBLE | 12.0 | 3 | 0 | 1.676600004429929e-05 | None |
| sample_small.json | MILP | OPTIMAL | 12.0 | 3 | 0 | 0.0010076819999085274 | 0.0 |

sample_medium: MILP giảm chi phí so với Baseline; sample_large: Baseline không tìm được nghiệm đầy đủ, không tính % giảm. Không so sánh chi phí khi thiếu nghiệm.
