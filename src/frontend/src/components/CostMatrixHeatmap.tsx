import React, { useMemo, useState } from 'react';
import type { AllocationItem, DatasetDetail } from '../types';
import { formatCost, formatPercent } from '../utils/format';

export function CostMatrixHeatmap({
  dataset,
  allocations,
  compareAllocations,
  algorithmLabel,
  onSelectOrder,
}: {
  dataset: DatasetDetail;
  allocations: AllocationItem[];
  compareAllocations?: AllocationItem[];
  algorithmLabel: 'MILP' | 'BASELINE';
  onSelectOrder?: (orderId: string) => void;
}) {
  const [filterMode, setFilterMode] = useState<'all' | 'regret' | 'changed'>('all');
  const [hoveredCol, setHoveredCol] = useState<string | null>(null);

  const warehouses = useMemo(
    () => [...dataset.warehouses].sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id)),
    [dataset.warehouses]
  );

  const orders = useMemo(
    () => [...dataset.orders].sort((a, b) => a.order_id.localeCompare(b.order_id)),
    [dataset.orders]
  );

  const allocMap = useMemo(() => {
    const map = new Map<string, string>();
    allocations.forEach((a) => map.set(a.order_id, a.warehouse_id));
    return map;
  }, [allocations]);

  const compareMap = useMemo(() => {
    const map = new Map<string, string>();
    (compareAllocations ?? []).forEach((a) => map.set(a.order_id, a.warehouse_id));
    return map;
  }, [compareAllocations]);

  const hasCompare = !!compareAllocations && compareAllocations.length > 0;

  const diagMap = useMemo(
    () => new Map(dataset.constraint_preview.order_diagnostics.map((d) => [d.order_id, d])),
    [dataset.constraint_preview]
  );

  const rowStats = useMemo(() => {
    const map = new Map<string, { min: number; max: number }>();
    orders.forEach((o) => {
      const vals = Object.values(o.shipping_costs);
      if (vals.length > 0) {
        map.set(o.order_id, { min: Math.min(...vals), max: Math.max(...vals) });
      }
    });
    return map;
  }, [orders]);

  const globalMaxCost = useMemo(() => {
    let m = 0;
    orders.forEach((o) => {
      Object.values(o.shipping_costs).forEach((v) => {
        if (v > m) m = v;
      });
    });
    return m || 1;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (filterMode === 'all') return true;
      const assignedWh = allocMap.get(o.order_id);
      if (filterMode === 'regret') {
        const st = rowStats.get(o.order_id);
        const cost = assignedWh ? o.shipping_costs[assignedWh] : null;
        return cost !== null && cost !== undefined && st && cost - st.min > 1e-6;
      }
      if (filterMode === 'changed') {
        const cmpWh = compareMap.get(o.order_id);
        return !!assignedWh && !!cmpWh && assignedWh !== cmpWh;
      }
      return true;
    });
  }, [orders, filterMode, allocMap, rowStats, compareMap]);

  const whSummary = useMemo(() => {
    const map = new Map<string, { count: number; totalCost: number }>();
    warehouses.forEach((w) => map.set(w.warehouse_id, { count: 0, totalCost: 0 }));
    allocations.forEach((a) => {
      const prev = map.get(a.warehouse_id) ?? { count: 0, totalCost: 0 };
      map.set(a.warehouse_id, { count: prev.count + 1, totalCost: prev.totalCost + a.shipping_cost });
    });
    return map;
  }, [warehouses, allocations]);

  const regretCount = useMemo(
    () =>
      orders.filter((o) => {
        const wh = allocMap.get(o.order_id);
        const st = rowStats.get(o.order_id);
        return wh && st && o.shipping_costs[wh] - st.min > 1e-6;
      }).length,
    [orders, allocMap, rowStats]
  );

  const changedCount = useMemo(
    () =>
      hasCompare
        ? orders.filter((o) => {
            const wh = allocMap.get(o.order_id);
            const cwh = compareMap.get(o.order_id);
            return wh && cwh && wh !== cwh;
          }).length
        : 0,
    [hasCompare, orders, allocMap, compareMap]
  );

  function getCellBg(orderId: string, cost: number, eligible: boolean, isAssigned: boolean): string {
    if (isAssigned) return 'bg-blue-600 text-white font-semibold';
    if (!eligible) return 'bg-slate-100 text-slate-400 line-through';
    const st = rowStats.get(orderId);
    if (!st || st.max === st.min) return 'bg-emerald-50 text-emerald-900';
    const ratio = (cost - st.min) / (st.max - st.min);
    if (ratio <= 0.2) return 'bg-emerald-50 text-emerald-900';
    if (ratio <= 0.5) return 'bg-slate-50 text-slate-800';
    if (ratio <= 0.8) return 'bg-amber-50 text-amber-900';
    return 'bg-red-50/85 text-red-900';
  }

  return (
    <div className="space-y-3">
      {/* Toolbar & legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Lọc ma trận chi phí">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
              filterMode === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tất cả ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('regret')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
              filterMode === 'regret' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Có Regret ({regretCount})
          </button>
          {hasCompare && (
            <button
              type="button"
              onClick={() => setFilterMode('changed')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                filterMode === 'changed' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đổi kho ({changedCount})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-blue-600" aria-hidden="true" /> Chọn ({algorithmLabel})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-emerald-200 bg-emerald-50" aria-hidden="true" /> Rẻ nhất
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-amber-200 bg-amber-50" aria-hidden="true" /> Trung bình/Cao
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-red-200 bg-red-50" aria-hidden="true" /> Đắt nhất
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-slate-200 bg-slate-100" aria-hidden="true" /> Không đạt
          </span>
        </div>
      </div>

      <div className="max-h-[500px] overflow-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full border-separate border-spacing-0 text-left text-xs tabular-nums">
          <thead className="sticky top-0 z-10 bg-slate-50">
            <tr>
              <th className="sticky left-0 z-20 border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-700 whitespace-nowrap">
                Đơn hàng
              </th>
              {warehouses.map((w) => (
                <th
                  key={w.warehouse_id}
                  onMouseEnter={() => setHoveredCol(w.warehouse_id)}
                  onMouseLeave={() => setHoveredCol(null)}
                  className={`border-b border-slate-200 px-3 py-2.5 text-center font-mono font-semibold whitespace-nowrap transition-colors ${
                    hoveredCol === w.warehouse_id ? 'bg-blue-50 text-blue-800' : 'text-slate-700'
                  }`}
                >
                  <div>{w.warehouse_id}</div>
                  <div className="font-sans text-[10px] font-normal text-slate-400">
                    NL {w.capacity_orders}
                  </div>
                </th>
              ))}
              <th className="border-b border-l border-slate-200 px-3 py-2.5 text-right font-semibold text-slate-700 whitespace-nowrap">
                Regret (Δ min)
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredOrders.map((order) => {
              const assignedWh = allocMap.get(order.order_id);
              const compareWh = compareMap.get(order.order_id);
              const isChanged = hasCompare && assignedWh && compareWh && assignedWh !== compareWh;
              const diag = diagMap.get(order.order_id);
              const st = rowStats.get(order.order_id);
              const assignedCost = assignedWh ? order.shipping_costs[assignedWh] : null;
              const regret =
                assignedCost !== null && assignedCost !== undefined && st
                  ? Math.round((assignedCost - st.min) * 1e6) / 1e6
                  : null;

              return (
                <tr key={order.order_id} className="group">
                  <td className="sticky left-0 z-[1] border-b border-r border-slate-100 bg-white px-3 py-1.5 group-hover:bg-blue-50/40 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectOrder?.(order.order_id)}
                      className="font-mono font-semibold text-blue-700 hover:underline"
                    >
                      {order.order_id}
                    </button>
                    {isChanged && (
                      <span className="ml-1.5 font-mono text-[10px] font-medium text-emerald-700">
                        {compareWh}→{assignedWh}
                      </span>
                    )}
                  </td>
                  {warehouses.map((w) => {
                    const hasRoute = w.warehouse_id in order.shipping_costs;
                    const cost = order.shipping_costs[w.warehouse_id];
                    const ev = diag?.warehouse_evaluations.find((e) => e.warehouse_id === w.warehouse_id);
                    const eligible = ev?.eligible ?? false;
                    const isAssigned = assignedWh === w.warehouse_id;
                    const deltaFromMin = hasRoute && st ? Math.round((cost - st.min) * 100) / 100 : null;
                    const widthPct = hasRoute ? Math.min(100, (cost / globalMaxCost) * 100) : 0;

                    if (!hasRoute) {
                      return (
                        <td
                          key={w.warehouse_id}
                          onMouseEnter={() => setHoveredCol(w.warehouse_id)}
                          onMouseLeave={() => setHoveredCol(null)}
                          title={`${order.order_id} → ${w.warehouse_id}: Không có tuyến vận chuyển`}
                          className="border-b border-slate-100 bg-slate-50/70 px-3 py-1.5 text-center text-slate-300"
                        >
                          —
                        </td>
                      );
                    }

                    return (
                      <td
                        key={w.warehouse_id}
                        onMouseEnter={() => setHoveredCol(w.warehouse_id)}
                        onMouseLeave={() => setHoveredCol(null)}
                        title={`${order.order_id} → ${w.warehouse_id}: ${formatCost(cost)}${
                          deltaFromMin !== null && deltaFromMin > 0 ? ` (+${formatCost(deltaFromMin)} so với rẻ nhất)` : ' (rẻ nhất)'
                        }${!eligible ? ` · Không đủ điều kiện` : ''}${isAssigned ? ` · Đã chọn bởi ${algorithmLabel}` : ''}`}
                        onClick={() => onSelectOrder?.(order.order_id)}
                        className={`cursor-pointer border-b border-white px-2.5 py-1.5 text-center font-mono transition-all ${
                          hoveredCol === w.warehouse_id && !isAssigned ? 'brightness-95' : ''
                        } ${getCellBg(order.order_id, cost, eligible, isAssigned)}`}
                      >
                        <div>{formatCost(cost)}</div>
                        <div className={`mx-auto mt-0.5 h-1 w-12 overflow-hidden rounded-full ${isAssigned ? 'bg-white/30' : 'bg-slate-900/10'}`}>
                          <div
                            className={`h-full rounded-full ${isAssigned ? 'bg-white' : eligible ? 'bg-slate-700/50' : 'bg-slate-400/50'}`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </td>
                    );
                  })}
                  <td
                    className={`border-b border-l border-slate-100 px-3 py-1.5 text-right font-mono whitespace-nowrap ${
                      regret === null
                        ? 'text-slate-400'
                        : regret === 0
                        ? 'text-emerald-700'
                        : 'text-amber-700 font-medium'
                    }`}
                  >
                    {regret === null ? '—' : regret === 0 ? '0 (rẻ nhất)' : `+${formatCost(regret)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {allocations.length > 0 && (
            <tfoot className="sticky bottom-0 z-10 bg-slate-50">
              <tr>
                <td className="sticky left-0 z-20 border-t border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                  Tổng ({algorithmLabel})
                </td>
                {warehouses.map((w) => {
                  const st = whSummary.get(w.warehouse_id) ?? { count: 0, totalCost: 0 };
                  const pct = w.capacity_orders > 0 ? Math.min(100, (st.count / w.capacity_orders) * 100) : 0;
                  return (
                    <td key={w.warehouse_id} className="border-t border-slate-200 px-2.5 py-2 text-center">
                      <div className="font-mono text-[11px] font-semibold text-slate-900">
                        {st.count}/{w.capacity_orders} đơn
                      </div>
                      <div className="mx-auto my-1 h-1.5 w-14 overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">
                        Σ {formatCost(st.totalCost)} ({formatPercent(pct, 0)})
                      </div>
                    </td>
                  );
                })}
                <td className="border-t border-l border-slate-200 px-3 py-2 text-right font-mono text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                  {formatCost(allocations.reduce((s, a) => s + a.shipping_cost, 0))}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
