import React, { useMemo, useState } from 'react';
import type { AllocationItem, DatasetDetail } from '../types';
import { formatCost } from '../utils/format';

const WH_COLORS = [
  '#2563EB', // blue-600
  '#0D9488', // teal-600
  '#4F46E5', // indigo-600
  '#D97706', // amber-600
  '#059669', // emerald-600
  '#E11D48', // rose-600
  '#0284C7', // sky-600
  '#7C3AED', // violet-600
];

type Lens = 'warehouse' | 'regret' | 'flexibility';

/**
 * Interactive All-at-Once Order Health & Assignment Matrix.
 * Displays EVERY order in the dataset simultaneously (no pagination blindness)
 * as compact clickable tiles with 3 instant visual lenses:
 * - Warehouse assignment color
 * - Regret (Δ vs cheapest eligible route)
 * - Flexibility (eligible warehouse count / infeasibility risk)
 */
export function OrderVisualMatrix({
  dataset,
  allocations,
  compareAllocations,
  algorithmLabel = 'MILP',
  onSelectOrder,
  visibleOrderIds,
}: {
  dataset: DatasetDetail;
  allocations: AllocationItem[];
  compareAllocations?: AllocationItem[];
  algorithmLabel?: string;
  onSelectOrder: (orderId: string) => void;
  visibleOrderIds?: Set<string>;
}) {
  const [lens, setLens] = useState<Lens>('warehouse');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const sortedWarehouses = useMemo(
    () => [...dataset.warehouses].sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id)),
    [dataset.warehouses]
  );

  const whColorMap = useMemo(() => {
    const m = new Map<string, string>();
    sortedWarehouses.forEach((w, idx) => m.set(w.warehouse_id, WH_COLORS[idx % WH_COLORS.length]));
    return m;
  }, [sortedWarehouses]);

  const allocMap = useMemo(
    () => new Map(allocations.map((a) => [a.order_id, a])),
    [allocations]
  );
  const compareMap = useMemo(
    () => new Map((compareAllocations ?? []).map((a) => [a.order_id, a])),
    [compareAllocations]
  );
  const diagMap = useMemo(
    () => new Map(dataset.constraint_preview.order_diagnostics.map((d) => [d.order_id, d])),
    [dataset.constraint_preview]
  );

  const tiles = useMemo(() => {
    return [...dataset.orders]
      .sort((a, b) => a.order_id.localeCompare(b.order_id))
      .map((order) => {
        const alloc = allocMap.get(order.order_id);
        const cmp = compareMap.get(order.order_id);
        const diag = diagMap.get(order.order_id);
        const eligibleCosts = (diag?.warehouse_evaluations ?? [])
          .filter((ev) => ev.eligible && ev.shipping_cost !== null)
          .map((ev) => ev.shipping_cost as number);
        const minEligible = eligibleCosts.length > 0 ? Math.min(...eligibleCosts) : null;
        const regret =
          alloc && minEligible !== null ? Math.max(0, Math.round((alloc.shipping_cost - minEligible) * 100) / 100) : 0;
        const isChanged = !!alloc && !!cmp && alloc.warehouse_id !== cmp.warehouse_id;
        return {
          order,
          alloc,
          cmp,
          eligibleCount: diag?.eligible_count ?? 0,
          regret,
          isChanged,
          isDimmed: visibleOrderIds ? !visibleOrderIds.has(order.order_id) : false,
        };
      });
  }, [dataset.orders, allocMap, compareMap, diagMap, visibleOrderIds]);

  const maxRegret = useMemo(() => Math.max(1, ...tiles.map((t) => t.regret)), [tiles]);
  const hoveredTile = hoveredId ? tiles.find((t) => t.order.order_id === hoveredId) : null;

  function getTileStyle(t: (typeof tiles)[number]): { bg: string; fg: string; border?: string } {
    if (lens === 'warehouse') {
      if (t.eligibleCount === 0) return { bg: '#FEE2E2', fg: '#991B1B', border: '#FCA5A5' };
      if (!t.alloc) return { bg: '#F1F5F9', fg: '#475569', border: '#CBD5E1' };
      const c = whColorMap.get(t.alloc.warehouse_id) ?? '#2563EB';
      return { bg: c, fg: '#FFFFFF', border: t.isChanged ? '#0F172A' : c };
    }
    if (lens === 'regret') {
      if (!t.alloc) return { bg: '#F1F5F9', fg: '#64748B', border: '#CBD5E1' };
      if (t.regret <= 1e-6) return { bg: '#DCFCE7', fg: '#166534', border: '#86EFAC' };
      const ratio = t.regret / maxRegret;
      if (ratio > 0.55) return { bg: '#FEE2E2', fg: '#991B1B', border: '#FCA5A5' };
      return { bg: '#FEF3C7', fg: '#92400E', border: '#FCD34D' };
    }
    // flexibility
    if (t.eligibleCount === 0) return { bg: '#DC2626', fg: '#FFFFFF', border: '#991B1B' };
    if (t.eligibleCount === 1) return { bg: '#F59E0B', fg: '#FFFFFF', border: '#B45309' };
    if (t.eligibleCount === 2) return { bg: '#DBEAFE', fg: '#1E40AF', border: '#93C5FD' };
    return { bg: '#D1FAE5', fg: '#065F46', border: '#6EE7B7' };
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-slate-900">
            Lưới toàn cảnh {tiles.length} đơn hàng
          </h3>
          <p className="text-xs text-slate-500">
            Nhìn trọn mọi đơn hàng cùng lúc — nhấn vào từng ô để mở chẩn đoán và so sánh báo giá kho.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Chọn góc nhìn lưới đơn hàng">
          {[
            { id: 'warehouse' as const, label: 'Kho phân bổ' },
            { id: 'regret' as const, label: 'Độ lệch Regret' },
            { id: 'flexibility' as const, label: 'Độ linh hoạt' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={lens === tab.id}
              onClick={() => setLens(tab.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                lens === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tile Grid */}
      <div
        className="grid gap-1.5"
        style={{
          gridTemplateColumns: 'repeat(auto-fill, minmax(46px, 1fr))',
        }}
      >
        {tiles.map((t) => {
          const st = getTileStyle(t);
          const shortCode = t.order.order_id.replace('ORD-', '#');
          return (
            <button
              key={t.order.order_id}
              type="button"
              onMouseEnter={() => setHoveredId(t.order.order_id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => onSelectOrder(t.order.order_id)}
              title={`${t.order.order_id} · ${t.alloc ? `${t.alloc.warehouse_id} (${formatCost(t.alloc.shipping_cost)})` : 'Chưa gán'} · ${t.eligibleCount}/${sortedWarehouses.length} kho đủ điều kiện`}
              style={{
                backgroundColor: st.bg,
                color: st.fg,
                borderColor: st.border,
              }}
              className={`relative flex h-11 flex-col items-center justify-center rounded-md border font-mono text-[11px] font-semibold transition-transform hover:scale-105 hover:z-10 tabular-nums ${
                t.isDimmed ? 'opacity-20' : 'opacity-100'
              }`}
            >
              <span>{shortCode}</span>
              <span className="text-[9px] font-normal opacity-85">
                {lens === 'warehouse'
                  ? t.alloc
                    ? t.alloc.warehouse_id.replace('WH-', 'K')
                    : '—'
                  : lens === 'regret'
                  ? t.alloc
                    ? t.regret === 0
                      ? '0'
                      : `+${formatCost(t.regret)}`
                    : '—'
                  : `${t.eligibleCount}k`}
              </span>
            </button>
          );
        })}
      </div>

      {/* Legend + Live Hover Inspector */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 tabular-nums min-h-[24px]">
        {hoveredTile ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-700">
            <span className="font-mono font-semibold text-blue-700">{hoveredTile.order.order_id}</span>
            <span>
              {hoveredTile.alloc
                ? `${algorithmLabel}: ${hoveredTile.alloc.warehouse_id} (${formatCost(hoveredTile.alloc.shipping_cost)})`
                : 'Chưa phân bổ'}
            </span>
            {hoveredTile.isChanged && hoveredTile.cmp && (
              <span className="font-medium text-emerald-700">
                Đổi từ {hoveredTile.cmp.warehouse_id} ({formatCost(hoveredTile.cmp.shipping_cost)})
              </span>
            )}
            <span>
              Đủ ĐK: <strong className="font-mono">{hoveredTile.eligibleCount}/{sortedWarehouses.length}</strong> kho
            </span>
            {hoveredTile.regret > 0 && (
              <span className="text-amber-700">Regret +{formatCost(hoveredTile.regret)}</span>
            )}
          </div>
        ) : lens === 'warehouse' ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {sortedWarehouses.map((w) => (
              <span key={w.warehouse_id} className="inline-flex items-center gap-1.5 font-mono">
                <span
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: whColorMap.get(w.warehouse_id) }}
                  aria-hidden="true"
                />
                {w.warehouse_id}
              </span>
            ))}
            <span className="text-slate-400">· Viền đậm: MILP đổi kho</span>
          </div>
        ) : lens === 'regret' ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-200 border border-emerald-400" aria-hidden="true" /> Tuyến rẻ nhất (0)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-200 border border-amber-400" aria-hidden="true" /> Lệch vừa
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-red-200 border border-red-400" aria-hidden="true" /> Lệch cao
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-red-600" aria-hidden="true" /> 0 kho (bất khả thi)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" aria-hidden="true" /> 1 kho (nút thắt)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-200 border border-blue-400" aria-hidden="true" /> 2 kho
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-200 border border-emerald-400" aria-hidden="true" /> 3+ kho linh hoạt
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
