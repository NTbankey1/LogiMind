import React, { useMemo, useState } from 'react';
import { Pin, PinOff } from 'lucide-react';
import type { AllocationItem, DatasetDetail } from '../types';
import { formatCost, formatPercent } from '../utils/format';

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

type FlowMode = 'routes' | 'sankey' | 'diff';

export function NetworkFlowMap({
  dataset,
  allocations,
  algorithmLabel,
  compareAllocations,
  compareLabel = 'BASELINE',
  defaultMode = 'routes',
  onSelectOrder,
  onSelectWarehouse,
  maxOrdersDisplay = 24,
}: {
  dataset: DatasetDetail;
  allocations: AllocationItem[];
  algorithmLabel: string;
  compareAllocations?: AllocationItem[];
  compareLabel?: string;
  defaultMode?: FlowMode;
  onSelectOrder?: (orderId: string) => void;
  onSelectWarehouse?: (warehouseId: string) => void;
  maxOrdersDisplay?: number;
}) {
  const hasCompare = !!compareAllocations && compareAllocations.length > 0;
  const [mode, setMode] = useState<FlowMode>(
    defaultMode === 'diff' && !hasCompare ? 'routes' : defaultMode
  );
  const [hoveredWh, setHoveredWh] = useState<string | null>(null);
  const [hoveredOrder, setHoveredOrder] = useState<string | null>(null);
  const [pinnedTarget, setPinnedTarget] = useState<{ kind: 'wh' | 'order'; id: string } | null>(null);

  const activeMode: FlowMode = mode === 'diff' && !hasCompare ? 'routes' : mode;

  const focusWh = hoveredWh ?? (pinnedTarget?.kind === 'wh' ? pinnedTarget.id : null);
  const focusOrder = hoveredOrder ?? (pinnedTarget?.kind === 'order' ? pinnedTarget.id : null);

  const sortedWarehouses = useMemo(
    () => [...dataset.warehouses].sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id)),
    [dataset.warehouses]
  );

  const whColorMap = useMemo(() => {
    const map = new Map<string, string>();
    sortedWarehouses.forEach((w, idx) => map.set(w.warehouse_id, WH_COLORS[idx % WH_COLORS.length]));
    return map;
  }, [sortedWarehouses]);

  const allocMap = useMemo(() => {
    const map = new Map<string, AllocationItem>();
    allocations.forEach((a) => map.set(a.order_id, a));
    return map;
  }, [allocations]);

  const compareMap = useMemo(() => {
    const map = new Map<string, AllocationItem>();
    (compareAllocations ?? []).forEach((a) => map.set(a.order_id, a));
    return map;
  }, [compareAllocations]);

  const reroutedSet = useMemo(() => {
    const set = new Set<string>();
    if (!hasCompare) return set;
    allocations.forEach((a) => {
      const c = compareMap.get(a.order_id);
      if (c && c.warehouse_id !== a.warehouse_id) set.add(a.order_id);
    });
    return set;
  }, [hasCompare, allocations, compareMap]);

  const whStats = useMemo(() => {
    const map = new Map<string, { count: number; cost: number }>();
    sortedWarehouses.forEach((w) => map.set(w.warehouse_id, { count: 0, cost: 0 }));
    allocations.forEach((a) => {
      const prev = map.get(a.warehouse_id) ?? { count: 0, cost: 0 };
      map.set(a.warehouse_id, { count: prev.count + 1, cost: prev.cost + a.shipping_cost });
    });
    return map;
  }, [sortedWarehouses, allocations]);

  const diagMap = useMemo(
    () => new Map(dataset.constraint_preview.order_diagnostics.map((d) => [d.order_id, d])),
    [dataset.constraint_preview]
  );

  const orderMap = useMemo(
    () => new Map(dataset.orders.map((o) => [o.order_id, o])),
    [dataset.orders]
  );

  const totalCost = useMemo(
    () => allocations.reduce((s, a) => s + a.shipping_cost, 0),
    [allocations]
  );

  // Cost tier classification for Sankey proportional ribbons
  const costBounds = useMemo(() => {
    const costs = allocations.map((a) => a.shipping_cost).sort((a, b) => a - b);
    if (costs.length === 0) return { p33: 0, p66: 0, min: 0, max: 0 };
    return {
      min: costs[0],
      max: costs[costs.length - 1],
      p33: costs[Math.floor((costs.length - 1) * 0.33)],
      p66: costs[Math.floor((costs.length - 1) * 0.66)],
    };
  }, [allocations]);

  function getCostTier(cost: number): 'low' | 'mid' | 'high' {
    if (costBounds.max === costBounds.min) return 'low';
    if (cost <= costBounds.p33) return 'low';
    if (cost <= costBounds.p66) return 'mid';
    return 'high';
  }

  const ordersToShow = useMemo(() => {
    const sorted = [...dataset.orders].sort((a, b) => a.order_id.localeCompare(b.order_id));
    if (activeMode === 'diff' && hasCompare) {
      const changed = sorted.filter((o) => reroutedSet.has(o.order_id));
      const unchanged = sorted.filter((o) => !reroutedSet.has(o.order_id));
      return [...changed, ...unchanged].slice(0, maxOrdersDisplay);
    }
    if (focusWh) {
      const assigned = sorted.filter((o) => allocMap.get(o.order_id)?.warehouse_id === focusWh);
      if (assigned.length > 0 && sorted.length > maxOrdersDisplay) {
        return assigned.slice(0, maxOrdersDisplay);
      }
    }
    return sorted.slice(0, maxOrdersDisplay);
  }, [dataset.orders, activeMode, hasCompare, reroutedSet, focusWh, allocMap, maxOrdersDisplay]);

  const isTruncated = dataset.orders.length > maxOrdersDisplay && !focusWh;

  // Routes / Diff SVG Layout geometry
  const width = 920;
  const whCount = sortedWarehouses.length;
  const ordCount = ordersToShow.length;
  const height = Math.max(360, whCount * 76 + 56, ordCount * 24 + 56);
  const topPad = 32;
  const bottomPad = 24;
  const usableH = height - topPad - bottomPad;

  const whX = 24;
  const whW = 224;
  const whRight = whX + whW;
  const ordW = 200;
  const ordX = width - ordW - 24;

  const whPositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number; h: number }>();
    const cardH = Math.min(60, Math.max(40, (usableH - (whCount - 1) * 10) / Math.max(1, whCount)));
    const totalStackH = whCount * cardH + Math.max(0, whCount - 1) * 10;
    const startY = topPad + (usableH - totalStackH) / 2;
    sortedWarehouses.forEach((w, idx) => {
      map.set(w.warehouse_id, {
        x: whX,
        y: startY + idx * (cardH + 10),
        h: cardH,
      });
    });
    return map;
  }, [sortedWarehouses, whCount, usableH]);

  const ordPositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number; h: number }>();
    const rowH = Math.min(26, Math.max(16, (usableH - (ordCount - 1) * 4) / Math.max(1, ordCount)));
    const totalStackH = ordCount * rowH + Math.max(0, ordCount - 1) * 4;
    const startY = topPad + (usableH - totalStackH) / 2;
    ordersToShow.forEach((o, idx) => {
      map.set(o.order_id, {
        x: ordX,
        y: startY + idx * (rowH + 4),
        h: rowH,
      });
    });
    return map;
  }, [ordersToShow, ordCount, usableH, ordX]);

  // Sankey layout calculation (Warehouse -> Cost Tier -> Outcome)
  const sankey = useMemo(() => {
    const total = Math.max(1, allocations.length);
    const svgW = 920;
    const svgH = 380;
    const padTop = 40;
    const padBottom = 30;
    const flowH = svgH - padTop - padBottom;
    const gap = 8;

    const whOrderCounts = sortedWarehouses.map((w) => ({
      wh: w,
      count: whStats.get(w.warehouse_id)?.count ?? 0,
      cost: whStats.get(w.warehouse_id)?.cost ?? 0,
      color: whColorMap.get(w.warehouse_id) ?? '#2563EB',
    }));

    const tiers = [
      { id: 'low' as const, label: 'Chi phí thấp', range: `≤ ${formatCost(costBounds.p33)}`, color: '#16A34A' },
      { id: 'mid' as const, label: 'Chi phí trung bình', range: `${formatCost(costBounds.p33)}–${formatCost(costBounds.p66)}`, color: '#2563EB' },
      { id: 'high' as const, label: 'Chi phí cao', range: `> ${formatCost(costBounds.p66)}`, color: '#D97706' },
    ];

    const tierCounts = new Map<'low' | 'mid' | 'high', { count: number; cost: number }>();
    tiers.forEach((t) => tierCounts.set(t.id, { count: 0, cost: 0 }));

    const linkCounts = new Map<string, { whId: string; tierId: 'low' | 'mid' | 'high'; count: number; cost: number }>();
    allocations.forEach((a) => {
      const t = getCostTier(a.shipping_cost);
      const tc = tierCounts.get(t)!;
      tc.count += 1;
      tc.cost += a.shipping_cost;
      const key = `${a.warehouse_id}::${t}`;
      const prev = linkCounts.get(key) ?? { whId: a.warehouse_id, tierId: t, count: 0, cost: 0 };
      prev.count += 1;
      prev.cost += a.shipping_cost;
      linkCounts.set(key, prev);
    });

    const activeWhs = whOrderCounts.filter((x) => x.count > 0);
    const activeTiers = tiers.filter((t) => (tierCounts.get(t.id)?.count ?? 0) > 0);

    const whAvailH = flowH - Math.max(0, activeWhs.length - 1) * gap;
    const tierAvailH = flowH - Math.max(0, activeTiers.length - 1) * gap;

    let cy = padTop;
    const leftNodes = activeWhs.map((x) => {
      const h = Math.max(18, (x.count / total) * whAvailH);
      const node = { ...x, y: cy, h, offset: 0 };
      cy += h + gap;
      return node;
    });

    cy = padTop;
    const rightNodes = activeTiers.map((t) => {
      const st = tierCounts.get(t.id)!;
      const h = Math.max(24, (st.count / total) * tierAvailH);
      const node = { ...t, ...st, y: cy, h, offset: 0 };
      cy += h + gap;
      return node;
    });

    const leftMap = new Map(leftNodes.map((n) => [n.wh.warehouse_id, n]));
    const rightMap = new Map(rightNodes.map((n) => [n.id, n]));

    const ribbons = Array.from(linkCounts.values())
      .sort((a, b) => a.whId.localeCompare(b.whId) || a.tierId.localeCompare(b.tierId))
      .map((l) => {
        const ln = leftMap.get(l.whId);
        const rn = rightMap.get(l.tierId);
        if (!ln || !rn) return null;
        const lh = (l.count / Math.max(1, ln.count)) * ln.h;
        const rh = (l.count / Math.max(1, rn.count)) * rn.h;
        const y0 = ln.y + ln.offset;
        const y1 = rn.y + rn.offset;
        ln.offset += lh;
        rn.offset += rh;
        return {
          ...l,
          color: ln.color,
          tierColor: rn.color,
          y0,
          lh,
          y1,
          rh,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return { svgW, svgH, leftNodes, rightNodes, ribbons };
  }, [allocations, sortedWarehouses, whStats, whColorMap, costBounds]);

  const focusedOrderAlloc = focusOrder ? allocMap.get(focusOrder) : undefined;
  const focusedOrderCompare = focusOrder ? compareMap.get(focusOrder) : undefined;
  const focusedOrderDiag = focusOrder ? diagMap.get(focusOrder) : undefined;
  const focusedOrderObj = focusOrder ? orderMap.get(focusOrder) : undefined;

  const focusedWhObj = focusWh ? sortedWarehouses.find((w) => w.warehouse_id === focusWh) : undefined;
  const focusedWhStats = focusWh ? whStats.get(focusWh) : undefined;

  return (
    <div className="space-y-3">
      {/* Mode Switcher + Legend strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Chế độ hiển thị sơ đồ luồng">
          {[
            { id: 'routes' as const, label: 'Tuyến đơn lẻ' },
            { id: 'sankey' as const, label: 'Luồng gộp (Sankey)' },
            ...(hasCompare ? [{ id: 'diff' as const, label: `Khác biệt (${reroutedSet.size} đổi kho)` }] : []),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeMode === tab.id}
              onClick={() => {
                setMode(tab.id);
                setPinnedTarget(null);
              }}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                activeMode === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
          {activeMode === 'diff' ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded bg-emerald-600" aria-hidden="true" />
                Điều hướng giảm chi phí
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded bg-amber-600" aria-hidden="true" />
                Điều hướng chấp nhận tăng
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded bg-slate-300" aria-hidden="true" />
                Giữ nguyên
              </span>
            </>
          ) : activeMode === 'sankey' ? (
            <span>Độ rộng dải băng tỷ lệ thuận với số lượng đơn hàng chuyển qua mỗi nhóm chi phí.</span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded bg-blue-600" aria-hidden="true" />
                Tuyến được chọn ({algorithmLabel})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0 w-4 border-t border-dashed border-slate-400" aria-hidden="true" />
                Tuyến thay thế hợp lệ
              </span>
            </>
          )}
        </div>
      </div>

      {/* Main SVG Canvas */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-slate-50/70">
        {activeMode === 'sankey' ? (
          <svg
            viewBox={`0 0 ${sankey.svgW} ${sankey.svgH}`}
            className="h-auto min-w-[680px] w-full select-none"
            role="img"
            aria-label={`Biểu đồ luồng Sankey phân bổ đơn hàng từ kho đến nhóm chi phí (${algorithmLabel})`}
          >
            <text x={28} y={24} fontSize={11} fontWeight={600} fill="#64748B">
              KHO PHÂN PHỐI ({sankey.leftNodes.length})
            </text>
            <text x={sankey.svgW - 220} y={24} fontSize={11} fontWeight={600} fill="#64748B">
              NHÓM MỨC CHI PHÍ VẬN CHUYỂN
            </text>

            {/* Proportional Ribbons */}
            {sankey.ribbons.map((r, i) => {
              const x0 = 236;
              const x1 = sankey.svgW - 226;
              const mx = (x0 + x1) / 2;
              const dimmed = focusWh !== null && focusWh !== r.whId;
              const d = `M ${x0} ${r.y0} C ${mx} ${r.y0}, ${mx} ${r.y1}, ${x1} ${r.y1} L ${x1} ${r.y1 + r.rh} C ${mx} ${r.y1 + r.rh}, ${mx} ${r.y0 + r.lh}, ${x0} ${r.y0 + r.lh} Z`;
              return (
                <path
                  key={`${r.whId}-${r.tierId}-${i}`}
                  d={d}
                  fill={r.color}
                  fillOpacity={dimmed ? 0.08 : 0.34}
                  stroke={r.color}
                  strokeOpacity={dimmed ? 0.1 : 0.55}
                  strokeWidth={0.75}
                  className="transition-opacity duration-150"
                >
                  <title>
                    {r.whId} → {r.tierId === 'low' ? 'Chi phí thấp' : r.tierId === 'mid' ? 'Chi phí TB' : 'Chi phí cao'}: {r.count} đơn (Σ {formatCost(r.cost)})
                  </title>
                </path>
              );
            })}

            {/* Left Warehouse Stacked Blocks */}
            {sankey.leftNodes.map((n) => {
              const share = totalCost > 0 ? (n.cost / totalCost) * 100 : 0;
              const dimmed = focusWh !== null && focusWh !== n.wh.warehouse_id;
              return (
                <g
                  key={n.wh.warehouse_id}
                  transform={`translate(28, ${n.y})`}
                  className="cursor-pointer"
                  opacity={dimmed ? 0.45 : 1}
                  onMouseEnter={() => setHoveredWh(n.wh.warehouse_id)}
                  onMouseLeave={() => setHoveredWh(null)}
                  onClick={() => onSelectWarehouse?.(n.wh.warehouse_id)}
                >
                  <rect width={208} height={n.h} rx={6} fill="#FFFFFF" stroke={n.color} strokeWidth={1.5} />
                  <rect width={10} height={n.h} rx={3} fill={n.color} />
                  <text x={18} y={n.h / 2 + (n.h > 34 ? -3 : 4)} fontSize={12} fontWeight={700} fontFamily="JetBrains Mono, monospace" fill="#0F172A">
                    {n.wh.warehouse_id}
                  </text>
                  <text x={198} y={n.h / 2 + (n.h > 34 ? -3 : 4)} textAnchor="end" fontSize={11} fontWeight={600} fontFamily="JetBrains Mono, monospace" fill={n.color}>
                    {n.count} đơn
                  </text>
                  {n.h > 34 && (
                    <text x={18} y={n.h / 2 + 12} fontSize={10} fontFamily="JetBrains Mono, monospace" fill="#64748B">
                      Σ {formatCost(n.cost)} ({formatPercent(share, 1)})
                    </text>
                  )}
                </g>
              );
            })}

            {/* Right Cost Tier Blocks */}
            {sankey.rightNodes.map((t) => {
              const share = allocations.length > 0 ? (t.count / allocations.length) * 100 : 0;
              return (
                <g key={t.id} transform={`translate(${sankey.svgW - 226}, ${t.y})`}>
                  <rect width={198} height={t.h} rx={6} fill="#FFFFFF" stroke={t.color} strokeWidth={1.5} />
                  <rect x={188} width={10} height={t.h} rx={3} fill={t.color} />
                  <text x={12} y={t.h / 2 + (t.h > 42 ? -4 : 4)} fontSize={12} fontWeight={600} fill="#0F172A">
                    {t.label}
                  </text>
                  {t.h > 42 && (
                    <text x={12} y={t.h / 2 + 12} fontSize={10.5} fontFamily="JetBrains Mono, monospace" fill="#64748B">
                      {t.count} đơn ({formatPercent(share, 0)}) · {t.range}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-auto min-w-[680px] w-full select-none"
            role="img"
            aria-label={`Sơ đồ mạng phân bổ từ kho đến đơn hàng theo thuật toán ${algorithmLabel}`}
          >
            <text x={whX} y={18} fontSize={11} fontWeight={600} fill="#64748B">
              KHO PHÂN PHỐI ({sortedWarehouses.length})
            </text>
            <text x={ordX} y={18} fontSize={11} fontWeight={600} fill="#64748B">
              ĐƠN HÀNG ({ordersToShow.length}
              {isTruncated ? ` / ${dataset.orders.length}` : ''})
            </text>

            {/* Alternative eligible dashed curves when focusing an order in routes mode */}
            {activeMode === 'routes' &&
              focusOrder &&
              focusedOrderDiag &&
              (() => {
                const ordPos = ordPositions.get(focusOrder);
                if (!ordPos) return null;
                const oy = ordPos.y + ordPos.h / 2;
                return focusedOrderDiag.eligible_warehouses.map((wid) => {
                  if (focusedOrderAlloc?.warehouse_id === wid) return null;
                  const whPos = whPositions.get(wid);
                  if (!whPos) return null;
                  const wy = whPos.y + whPos.h / 2;
                  const cpx = (whRight + ordX) / 2;
                  const routeCost = focusedOrderObj?.shipping_costs[wid];
                  return (
                    <g key={`alt-${wid}-${focusOrder}`}>
                      <path
                        d={`M ${whRight} ${wy} C ${cpx} ${wy}, ${cpx} ${oy}, ${ordX} ${oy}`}
                        fill="none"
                        stroke="#94A3B8"
                        strokeWidth={1.5}
                        strokeDasharray="5 4"
                      />
                      {routeCost !== undefined && (
                        <g transform={`translate(${cpx}, ${(wy + oy) / 2 - 2})`}>
                          <rect x={-26} y={-9} width={52} height={18} rx={4} fill="#FFFFFF" stroke="#CBD5E1" />
                          <text textAnchor="middle" y={4} fontSize={10} fontFamily="JetBrains Mono, monospace" fill="#475569">
                            {formatCost(routeCost)}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                });
              })()}

            {/* Diff mode: dashed previous route for rerouted orders */}
            {activeMode === 'diff' &&
              hasCompare &&
              ordersToShow.map((order) => {
                if (!reroutedSet.has(order.order_id)) return null;
                const prevAlloc = compareMap.get(order.order_id);
                if (!prevAlloc) return null;
                const whPos = whPositions.get(prevAlloc.warehouse_id);
                const ordPos = ordPositions.get(order.order_id);
                if (!whPos || !ordPos) return null;
                const wy = whPos.y + whPos.h / 2;
                const oy = ordPos.y + ordPos.h / 2;
                const cpx1 = whRight + (ordX - whRight) * 0.42;
                const cpx2 = whRight + (ordX - whRight) * 0.58;
                const hasFocus = focusWh !== null || focusOrder !== null;
                const isHl = focusOrder === order.order_id || focusWh === prevAlloc.warehouse_id;
                return (
                  <path
                    key={`old-${order.order_id}`}
                    d={`M ${whRight} ${wy} C ${cpx1} ${wy}, ${cpx2} ${oy}, ${ordX} ${oy}`}
                    fill="none"
                    stroke="#94A3B8"
                    strokeWidth={isHl ? 2 : 1.2}
                    strokeDasharray="4 4"
                    strokeOpacity={hasFocus ? (isHl ? 0.85 : 0.08) : 0.45}
                  />
                );
              })}

            {/* Assigned Allocation Curves */}
            {ordersToShow.map((order) => {
              const alloc = allocMap.get(order.order_id);
              if (!alloc) return null;
              const whPos = whPositions.get(alloc.warehouse_id);
              const ordPos = ordPositions.get(order.order_id);
              if (!whPos || !ordPos) return null;

              const wy = whPos.y + whPos.h / 2;
              const oy = ordPos.y + ordPos.h / 2;
              const cpx1 = whRight + (ordX - whRight) * 0.42;
              const cpx2 = whRight + (ordX - whRight) * 0.58;

              const isRerouted = activeMode === 'diff' && reroutedSet.has(order.order_id);
              const prevAlloc = compareMap.get(order.order_id);
              const delta = prevAlloc ? prevAlloc.shipping_cost - alloc.shipping_cost : 0;

              const color =
                activeMode === 'diff'
                  ? isRerouted
                    ? delta >= 0
                      ? '#16A34A'
                      : '#D97706'
                    : '#CBD5E1'
                  : whColorMap.get(alloc.warehouse_id) ?? '#2563EB';

              const hasFocus = focusWh !== null || focusOrder !== null;
              const isHighlighted = focusWh === alloc.warehouse_id || focusOrder === order.order_id;
              const opacity = hasFocus
                ? isHighlighted
                  ? 0.96
                  : 0.08
                : activeMode === 'diff'
                ? isRerouted
                  ? 0.92
                  : 0.3
                : 0.48;
              const strokeWidth = isHighlighted ? 3 : isRerouted ? 2.4 : 1.75;

              return (
                <path
                  key={`edge-${order.order_id}`}
                  d={`M ${whRight} ${wy} C ${cpx1} ${wy}, ${cpx2} ${oy}, ${ordX} ${oy}`}
                  fill="none"
                  stroke={color}
                  strokeWidth={strokeWidth}
                  strokeOpacity={opacity}
                  style={{ transition: 'stroke-opacity 150ms ease, stroke-width 150ms ease' }}
                />
              );
            })}

            {/* Warehouse Nodes */}
            {sortedWarehouses.map((w) => {
              const pos = whPositions.get(w.warehouse_id)!;
              const stats = whStats.get(w.warehouse_id) ?? { count: 0, cost: 0 };
              const color = whColorMap.get(w.warehouse_id) ?? '#2563EB';
              const pct = w.capacity_orders > 0 ? Math.min(100, (stats.count / w.capacity_orders) * 100) : 0;
              const isActive = focusWh === w.warehouse_id || focusedOrderAlloc?.warehouse_id === w.warehouse_id;
              const isPinned = pinnedTarget?.kind === 'wh' && pinnedTarget.id === w.warehouse_id;
              const dimmed = focusWh !== null && focusWh !== w.warehouse_id;

              return (
                <g
                  key={w.warehouse_id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  className="cursor-pointer"
                  opacity={dimmed ? 0.42 : 1}
                  onMouseEnter={() => setHoveredWh(w.warehouse_id)}
                  onMouseLeave={() => setHoveredWh(null)}
                  onClick={() => {
                    if (isPinned) {
                      setPinnedTarget(null);
                      onSelectWarehouse?.(w.warehouse_id);
                    } else {
                      setPinnedTarget({ kind: 'wh', id: w.warehouse_id });
                    }
                  }}
                  style={{ transition: 'opacity 150ms ease' }}
                >
                  <rect
                    width={whW}
                    height={pos.h}
                    rx={8}
                    fill="#FFFFFF"
                    stroke={isActive || isPinned ? color : '#CBD5E1'}
                    strokeWidth={isActive || isPinned ? 2 : 1}
                  />
                  <rect x={0} y={0} width={5} height={pos.h} rx={2.5} fill={color} />
                  <text x={14} y={pos.h > 48 ? 20 : 16} fontSize={12} fontWeight={700} fontFamily="JetBrains Mono, monospace" fill="#0F172A">
                    {w.warehouse_id}
                    {isPinned ? ' ●' : ''}
                  </text>
                  <text x={whW - 10} y={pos.h > 48 ? 20 : 16} textAnchor="end" fontSize={11} fontWeight={600} fontFamily="JetBrains Mono, monospace" fill={color}>
                    {stats.count}/{w.capacity_orders} ({formatPercent(pct, 0)})
                  </text>
                  <text x={14} y={pos.h > 48 ? 35 : 29} fontSize={10.5} fill="#64748B">
                    {w.name.slice(0, 18)} · Σ {formatCost(stats.cost)}
                  </text>
                  <rect x={14} y={pos.h - 10} width={whW - 24} height={4} rx={2} fill="#E2E8F0" />
                  <rect x={14} y={pos.h - 10} width={((whW - 24) * pct) / 100} height={4} rx={2} fill={color} />
                </g>
              );
            })}

            {/* Order Nodes */}
            {ordersToShow.map((o) => {
              const pos = ordPositions.get(o.order_id)!;
              const alloc = allocMap.get(o.order_id);
              const prevAlloc = compareMap.get(o.order_id);
              const isRerouted = activeMode === 'diff' && reroutedSet.has(o.order_id);
              const delta = prevAlloc && alloc ? prevAlloc.shipping_cost - alloc.shipping_cost : 0;

              const color =
                activeMode === 'diff'
                  ? isRerouted
                    ? delta >= 0
                      ? '#16A34A'
                      : '#D97706'
                    : '#94A3B8'
                  : alloc
                  ? whColorMap.get(alloc.warehouse_id) ?? '#2563EB'
                  : '#94A3B8';

              const isHighlighted =
                focusOrder === o.order_id || (focusWh !== null && alloc?.warehouse_id === focusWh);
              const isPinned = pinnedTarget?.kind === 'order' && pinnedTarget.id === o.order_id;
              const hasFocus = focusWh !== null || focusOrder !== null;
              const dimmed = hasFocus && !isHighlighted;

              return (
                <g
                  key={o.order_id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  className="cursor-pointer"
                  opacity={dimmed ? 0.32 : 1}
                  onMouseEnter={() => setHoveredOrder(o.order_id)}
                  onMouseLeave={() => setHoveredOrder(null)}
                  onClick={() => {
                    if (isPinned) {
                      setPinnedTarget(null);
                      onSelectOrder?.(o.order_id);
                    } else {
                      setPinnedTarget({ kind: 'order', id: o.order_id });
                    }
                  }}
                  style={{ transition: 'opacity 150ms ease' }}
                >
                  <rect
                    width={ordW}
                    height={pos.h}
                    rx={5}
                    fill={isHighlighted || isPinned ? '#EFF6FF' : isRerouted ? '#F0FDF4' : '#FFFFFF'}
                    stroke={isHighlighted || isPinned ? color : isRerouted ? color : '#CBD5E1'}
                    strokeWidth={isHighlighted || isPinned || isRerouted ? 1.5 : 1}
                  />
                  <circle cx={10} cy={pos.h / 2} r={3} fill={color} />
                  <text x={20} y={pos.h / 2 + 3.5} fontSize={10.5} fontWeight={600} fontFamily="JetBrains Mono, monospace" fill="#0F172A">
                    {o.order_id}
                  </text>
                  <text
                    x={ordW - 10}
                    y={pos.h / 2 + 3.5}
                    textAnchor="end"
                    fontSize={10}
                    fontWeight={isRerouted ? 600 : 400}
                    fontFamily="JetBrains Mono, monospace"
                    fill={isRerouted ? (delta >= 0 ? '#15803D' : '#B45309') : alloc ? '#334155' : '#94A3B8'}
                  >
                    {isRerouted && prevAlloc
                      ? `${prevAlloc.warehouse_id}→${alloc?.warehouse_id}`
                      : alloc
                      ? formatCost(alloc.shipping_cost)
                      : 'N/A'}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>

      {/* Live Contextual Inspector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 px-4 py-2.5 text-xs text-slate-600 tabular-nums min-h-[42px]">
        {focusedOrderObj && focusedOrderAlloc ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900">
              {pinnedTarget?.kind === 'order' && <Pin className="h-3 w-3 text-blue-600" aria-hidden="true" />}
              {focusedOrderObj.order_id}
            </span>
            <span>
              Kho: <strong className="font-mono text-blue-700">{focusedOrderAlloc.warehouse_id}</strong>
            </span>
            <span>
              Chi phí: <strong className="font-mono text-slate-900">{formatCost(focusedOrderAlloc.shipping_cost)}</strong>
            </span>
            {focusedOrderCompare && focusedOrderCompare.warehouse_id !== focusedOrderAlloc.warehouse_id && (
              <span className="font-mono font-medium text-emerald-700">
                {compareLabel}: {focusedOrderCompare.warehouse_id} ({formatCost(focusedOrderCompare.shipping_cost)})
              </span>
            )}
            <span className="text-slate-500">
              SKU: {Object.entries(focusedOrderObj.items).map(([k, v]) => `${k} ×${v}`).join(', ')}
            </span>
          </div>
        ) : focusedWhObj && focusedWhStats ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900">
              {pinnedTarget?.kind === 'wh' && <Pin className="h-3 w-3 text-blue-600" aria-hidden="true" />}
              {focusedWhObj.warehouse_id} — {focusedWhObj.name}
            </span>
            <span>
              Tải: <strong className="font-mono text-slate-900">{focusedWhStats.count}/{focusedWhObj.capacity_orders}</strong> đơn
            </span>
            <span>
              Tổng chi phí: <strong className="font-mono text-slate-900">{formatCost(focusedWhStats.cost)}</strong>
            </span>
            <span>
              TB/đơn:{' '}
              <strong className="font-mono text-slate-900">
                {focusedWhStats.count > 0 ? formatCost(focusedWhStats.cost / focusedWhStats.count) : '—'}
              </strong>
            </span>
          </div>
        ) : (
          <span className="text-slate-500">
            {isTruncated
              ? `Đang hiển thị ${maxOrdersDisplay}/${dataset.orders.length} đơn. Chuyển sang 'Luồng gộp (Sankey)' để xem toàn bộ tỷ trọng, hoặc di chuột / nhấn để ghim từng kho.`
              : 'Di chuột để xem nhanh thông tin tuyến và SKU, hoặc nhấn vào kho / đơn hàng để ghim (nhấn lần nữa để mở bảng chi tiết).'}
          </span>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {pinnedTarget && (
            <>
              <button
                type="button"
                onClick={() =>
                  pinnedTarget.kind === 'wh'
                    ? onSelectWarehouse?.(pinnedTarget.id)
                    : onSelectOrder?.(pinnedTarget.id)
                }
                className="font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                Mở chi tiết
              </button>
              <button
                type="button"
                onClick={() => setPinnedTarget(null)}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 whitespace-nowrap"
              >
                <PinOff className="h-3 w-3" aria-hidden="true" /> Bỏ ghim
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
