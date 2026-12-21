import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Play,
  Power,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DatasetDetail, SimulationResponse } from '../types';
import { runSimulation } from '../api';
import { formatCost, formatDuration, formatPercent, getTerminationLabel } from '../utils/format';
import { ChartContainer, ErrorState, StatusBadge } from './ui';
import { NetworkFlowMap } from './NetworkFlowMap';

export function WhatIfSimulator({
  dataset,
  onInspectOrder,
}: {
  dataset: DatasetDetail;
  onInspectOrder?: (orderId: string) => void;
}) {
  const sortedWarehouses = useMemo(
    () => [...dataset.warehouses].sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id)),
    [dataset.warehouses]
  );

  const [capacityOverrides, setCapacityOverrides] = useState<Record<string, number>>(() =>
    Object.fromEntries(sortedWarehouses.map((w) => [w.warehouse_id, w.capacity_orders]))
  );
  const [disabledIds, setDisabledIds] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SimulationResponse | null>(null);

  const totalOrigCap = sortedWarehouses.reduce((s, w) => s + w.capacity_orders, 0);
  const totalSimCap = sortedWarehouses.reduce(
    (s, w) => s + (disabledIds.includes(w.warehouse_id) ? 0 : (capacityOverrides[w.warehouse_id] ?? w.capacity_orders)),
    0
  );

  function toggleWarehouse(wid: string) {
    setDisabledIds((prev) =>
      prev.includes(wid) ? prev.filter((id) => id !== wid) : [...prev, wid]
    );
  }

  function handleReset() {
    setCapacityOverrides(Object.fromEntries(sortedWarehouses.map((w) => [w.warehouse_id, w.capacity_orders])));
    setDisabledIds([]);
    setResult(null);
    setError('');
  }

  async function handleRunSim() {
    setRunning(true);
    setError('');
    try {
      const res = await runSimulation({
        dataset_id: dataset.dataset_id,
        capacity_overrides: capacityOverrides,
        disabled_warehouses: disabledIds,
        time_limit_seconds: 15,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi chạy mô phỏng What-If');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Mô phỏng độ nhạy & sự cố kho (Real-time HiGHS MILP What-If)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Điều chỉnh năng lực xử lý hoặc tạm ngưng hoạt động bất kỳ kho nào — backend sẽ chạy lại bộ giải HiGHS thật trên bản sao tạm mà không làm thay đổi dataset gốc.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Đặt lại
            </button>
            <button
              type="button"
              disabled={running}
              onClick={handleRunSim}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              {running ? 'Đang mô phỏng...' : 'Chạy mô phỏng'}
            </button>
          </div>
        </div>

        {/* Warehouse controls grid */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {sortedWarehouses.map((w) => {
            const isOff = disabledIds.includes(w.warehouse_id);
            const val = capacityOverrides[w.warehouse_id] ?? w.capacity_orders;
            const maxSlider = Math.max(w.capacity_orders + 6, dataset.orders.length);
            const diff = (isOff ? 0 : val) - w.capacity_orders;
            return (
              <div
                key={w.warehouse_id}
                className={`rounded-lg border p-3.5 transition-colors ${
                  isOff ? 'border-red-200 bg-red-50/40' : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-slate-900">{w.warehouse_id}</div>
                    <div className="truncate text-[11px] text-slate-500">{w.name}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleWarehouse(w.warehouse_id)}
                    aria-label={isOff ? `Bật lại kho ${w.warehouse_id}` : `Tạm ngưng kho ${w.warehouse_id}`}
                    className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                      isOff
                        ? 'border-red-300 bg-red-600 text-white hover:bg-red-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    <Power className="h-3 w-3" aria-hidden="true" />
                    {isOff ? 'Tắt' : 'Bật'}
                  </button>
                </div>

                <div className="mt-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-slate-500">Năng lực giả định</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {isOff ? 0 : val}{' '}
                      <span
                        className={`text-[11px] font-normal ${
                          diff < 0 ? 'text-red-700' : diff > 0 ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        ({diff > 0 ? `+${diff}` : diff})
                      </span>
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={maxSlider}
                    value={isOff ? 0 : val}
                    disabled={isOff}
                    aria-label={`Điều chỉnh năng lực kho ${w.warehouse_id}`}
                    onChange={(e) =>
                      setCapacityOverrides((prev) => ({
                        ...prev,
                        [w.warehouse_id]: Number(e.target.value),
                      }))
                    }
                    className="h-1.5 w-full cursor-pointer accent-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-4 py-2.5 text-xs tabular-nums">
          <span className="text-slate-600">
            Tổng công suất: <strong className="font-mono text-slate-900">{totalOrigCap}</strong>{' '}
            <ArrowRight className="mx-1 inline h-3 w-3 text-slate-400" aria-hidden="true" />{' '}
            <strong
              className={`font-mono ${
                totalSimCap < dataset.orders.length ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {totalSimCap}
            </strong>{' '}
            / {dataset.orders.length} đơn hàng
          </span>
          {totalSimCap < dataset.orders.length && (
            <span className="inline-flex items-center gap-1 font-medium text-red-700">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Dự báo vô nghiệm (thiếu {dataset.orders.length - totalSimCap} slot)
            </span>
          )}
        </div>
      </div>

      {error && <ErrorState title="Lỗi mô phỏng What-If" message={error} onRetry={handleRunSim} />}

      {result && (
        <div className="space-y-4">
          {/* Before vs After Summary */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">MILP Gốc</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {formatCost(result.original_milp.summary.shipping_cost)}
              </div>
              <div className="mt-1.5">
                <StatusBadge status={result.original_milp.status} compact />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">MILP Mô phỏng</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {formatCost(result.simulated_milp.summary.shipping_cost)}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <StatusBadge status={result.simulated_milp.status} compact />
                <span className="font-mono text-[11px] text-slate-500">
                  {formatDuration(result.simulated_milp.summary.solve_time_seconds)}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Tác động chi phí (Δ)</div>
              <div
                className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                  result.delta_cost === null
                    ? 'text-slate-900'
                    : result.delta_cost > 0
                    ? 'text-red-700'
                    : result.delta_cost < 0
                    ? 'text-emerald-700'
                    : 'text-slate-900'
                }`}
              >
                {result.delta_cost !== null
                  ? `${result.delta_cost > 0 ? '+' : ''}${formatCost(result.delta_cost)}`
                  : 'N/A'}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {result.delta_pct !== null
                  ? `${result.delta_pct > 0 ? '+' : ''}${formatPercent(result.delta_pct, 2)} so với gốc`
                  : getTerminationLabel(result.simulated_milp.termination_reason)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Đơn hàng bị điều hướng lại</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {result.rerouted_orders.length} / {dataset.orders.length}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {result.status_changed
                  ? 'Trạng thái khả thi đã thay đổi!'
                  : result.simulated_baseline.status === 'NO_SOLUTION_FOUND'
                  ? 'Baseline thất bại ở kịch bản này'
                  : 'Giữ nguyên tính khả thi'}
              </div>
            </div>
          </div>

          {/* Before vs After Warehouse Load Chart */}
          <ChartContainer
            title="So sánh tải kho trước và sau mô phỏng"
            subtitle="Đối chiếu số đơn hàng được phân bổ giữa MILP gốc và kịch bản What-If"
          >
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={sortedWarehouses.map((w) => {
                    const origUsed = result.original_milp.warehouse_utilization.find((u) => u.warehouse_id === w.warehouse_id)?.used_capacity_orders ?? 0;
                    const simUsed = result.simulated_milp.warehouse_utilization.find((u) => u.warehouse_id === w.warehouse_id)?.used_capacity_orders ?? 0;
                    const simCap = disabledIds.includes(w.warehouse_id) ? 0 : (capacityOverrides[w.warehouse_id] ?? w.capacity_orders);
                    return {
                      name: w.warehouse_id,
                      origUsed,
                      simUsed,
                      simCap,
                    };
                  })}
                  margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
                  barGap={3}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                    formatter={(val, name) => [
                      `${val} đơn`,
                      name === 'origUsed' ? 'Tải gốc' : name === 'simUsed' ? 'Tải mô phỏng' : 'Trần năng lực mới',
                    ]}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 12 }}
                    formatter={(v) => (v === 'origUsed' ? 'Tải gốc' : v === 'simUsed' ? 'Tải mô phỏng' : 'Trần năng lực mới')}
                  />
                  <Bar dataKey="origUsed" fill="#64748B" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="simUsed" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  <Bar dataKey="simCap" fill="#CBD5E1" radius={[4, 4, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>

          {/* Interactive Network Reroute Diff Map */}
          {result.simulated_milp.allocations.length > 0 && result.original_milp.allocations.length > 0 && (
            <ChartContainer
              title="Bản đồ điều hướng mạng lưới khi mô phỏng"
              subtitle="Đường màu nổi bật thể hiện các đơn hàng buộc phải chuyển sang kho khác do thay đổi năng lực hoặc tắt kho"
            >
              <NetworkFlowMap
                dataset={dataset}
                allocations={result.simulated_milp.allocations}
                algorithmLabel="MILP mới"
                compareAllocations={result.original_milp.allocations}
                compareLabel="MILP gốc"
                defaultMode={result.rerouted_orders.length > 0 ? 'diff' : 'routes'}
                onSelectOrder={onInspectOrder}
                maxOrdersDisplay={24}
              />
            </ChartContainer>
          )}

          {result.rerouted_orders.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-5 py-3.5 text-xs font-semibold text-slate-900">
                Danh sách đơn bị điều hướng lại trong kịch bản What-If
              </div>
              <div className="max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2 font-medium">Mã đơn</th>
                      <th className="px-4 py-2 font-medium">Chuyển tuyến</th>
                      <th className="px-4 py-2 text-right font-medium">Chi phí gốc</th>
                      <th className="px-4 py-2 text-right font-medium">Chi phí mới</th>
                      <th className="px-4 py-2 text-right font-medium">Δ Chi phí</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.rerouted_orders.map((r) => (
                      <tr
                        key={r.order_id}
                        className="cursor-pointer hover:bg-blue-50/40"
                        onClick={() => onInspectOrder?.(r.order_id)}
                      >
                        <td className="px-4 py-2 font-mono font-semibold text-blue-700">{r.order_id}</td>
                        <td className="px-4 py-2 font-mono">
                          <span className="text-slate-500">{r.original_warehouse}</span>
                          <ArrowRight className="mx-1.5 inline h-3 w-3 text-slate-400" aria-hidden="true" />
                          <span className="font-semibold text-slate-900">{r.simulated_warehouse}</span>
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-slate-600">
                          {formatCost(r.original_cost)}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-slate-900">
                          {formatCost(r.simulated_cost)}
                        </td>
                        <td
                          className={`px-4 py-2 text-right font-mono font-semibold ${
                            r.delta_cost > 0 ? 'text-red-700' : r.delta_cost < 0 ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {r.delta_cost > 0 ? `+${formatCost(r.delta_cost)}` : formatCost(r.delta_cost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
