import React, { useMemo, useState } from 'react';
import { Compass, Info } from 'lucide-react';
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

/**
 * Mathematically honest 2D Cost-Affinity Topology Map.
 * Warehouses sit evenly on a clean radial ring (NO fake geography / lat-longs).
 * Each order is positioned strictly inside the ring via normalized inverse-cost
 * barycentric weighting from the real `shipping_costs` matrix — closer to cheaper
 * warehouses, farther from expensive or ineligible ones.
 * Long allocation tethers immediately expose capacity/inventory tension ("regret").
 */
export function CostTopologyMap({
  dataset,
  allocations,
  compareAllocations,
  algorithmLabel = 'MILP',
  compareLabel = 'Baseline',
  onSelectOrder,
  onSelectWarehouse,
}: {
  dataset: DatasetDetail;
  allocations: AllocationItem[];
  compareAllocations?: AllocationItem[];
  algorithmLabel?: string;
  compareLabel?: string;
  onSelectOrder?: (orderId: string) => void;
  onSelectWarehouse?: (warehouseId: string) => void;
}) {
  const hasCompare = !!compareAllocations && compareAllocations.length > 0;
  const [viewMode, setViewMode] = useState<'primary' | 'compare' | 'tension'>('primary');
  const [hoveredOrder, setHoveredOrder] = useState<string | null>(null);
  const [hoveredWh, setHoveredWh] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<string | null>(null);

  const effectiveMode = viewMode === 'compare' && !hasCompare ? 'primary' : viewMode;
  const focusOrderId = hoveredOrder ?? selectedOrder;

  const sortedWarehouses = useMemo(
    () => [...dataset.warehouses].sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id)),
    [dataset.warehouses]
  );

  const whColorMap = useMemo(() => {
    const m = new Map<string, string>();
    sortedWarehouses.forEach((w, idx) => m.set(w.warehouse_id, WH_COLORS[idx % WH_COLORS.length]));
    return m;
  }, [sortedWarehouses]);

  const primaryMap = useMemo(
    () => new Map(allocations.map((a) => [a.order_id, a])),
    [allocations]
  );
  const compareMap = useMemo(
    () => new Map((compareAllocations ?? []).map((a) => [a.order_id, a])),
    [compareAllocations]
  );

  const activeAllocMap = effectiveMode === 'compare' ? compareMap : primaryMap;

  const diagMap = useMemo(
    () => new Map(dataset.constraint_preview.order_diagnostics.map((d) => [d.order_id, d])),
    [dataset.constraint_preview]
  );

  // Canvas geometry
  const sizeW = 860;
  const sizeH = 470;
  const cx = sizeW / 2;
  const cy = sizeH / 2;
  const rx = 290;
  const ry = 175;

  // Place warehouses symmetrically around an ellipse
  const whCoords = useMemo(() => {
    const m = new Map<string, { x: number; y: number; angle: number }>();
    const n = Math.max(1, sortedWarehouses.length);
    sortedWarehouses.forEach((w, idx) => {
      const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
      m.set(w.warehouse_id, {
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
        angle,
      });
    });
    return m;
  }, [sortedWarehouses, cx, cy, rx, ry]);

  // Compute warehouse load counts for active allocation
  const whLoadMap = useMemo(() => {
    const m = new Map<string, number>();
    sortedWarehouses.forEach((w) => m.set(w.warehouse_id, 0));
    activeAllocMap.forEach((a) => m.set(a.warehouse_id, (m.get(a.warehouse_id) ?? 0) + 1));
    return m;
  }, [sortedWarehouses, activeAllocMap]);

  // Compute deterministic barycentric inverse-cost positions for all orders
  const orderNodes = useMemo(() => {
    const hashShift = (str: string, seed: number) => {
      let h = seed;
      for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) | 0;
      return ((Math.abs(h) % 100) / 100 - 0.5) * 18;
    };

    return dataset.orders.map((order) => {
      const diag = diagMap.get(order.order_id);
      const entries = Object.entries(order.shipping_costs);
      const minCost = entries.length > 0 ? Math.min(...entries.map(([, c]) => c)) : 0;

      let sumW = 0;
      let px = 0;
      let py = 0;

      entries.forEach(([wid, cost]) => {
        const wc = whCoords.get(wid);
        if (!wc) return;
        const isEligible = diag?.eligible_warehouses.includes(wid) ?? false;
        // Exponential affinity sharpens pull toward the genuinely cheapest warehouse
        const relativeGap = minCost > 0 ? (cost - minCost) / minCost : cost - minCost;
        const weight = Math.exp(-relativeGap * 2.2) * (isEligible ? 1 : 0.25);
        sumW += weight;
        px += wc.x * weight;
        py += wc.y * weight;
      });

      if (sumW > 0) {
        px = cx + (px / sumW - cx) * 0.92 + hashShift(order.order_id, 7);
        py = cy + (py / sumW - cy) * 0.92 + hashShift(order.order_id, 13);
      } else {
        px = cx + hashShift(order.order_id, 19) * 2;
        py = cy + hashShift(order.order_id, 23) * 2;
      }

      const assigned = activeAllocMap.get(order.order_id);
      const other = (effectiveMode === 'compare' ? primaryMap : compareMap).get(order.order_id);
      const regret = assigned ? Math.max(0, Math.round((assigned.shipping_cost - minCost) * 100) / 100) : 0;
      const isDiff = hasCompare && assigned && other && assigned.warehouse_id !== other.warehouse_id;
      const cheapestWh = entries.sort((a, b) => a[1] - b[1])[0]?.[0] ?? null;

      return {
        order,
        x: px,
        y: py,
        assigned,
        other,
        minCost,
        cheapestWh,
        regret,
        isDiff: !!isDiff,
        eligibleCount: diag?.eligible_count ?? 0,
      };
    });
  }, [dataset.orders, diagMap, whCoords, activeAllocMap, primaryMap, compareMap, effectiveMode, hasCompare, cx, cy]);

  const maxRegret = useMemo(
    () => Math.max(1, ...orderNodes.map((n) => n.regret)),
    [orderNodes]
  );

  const tensionOrdersCount = useMemo(
    () => orderNodes.filter((n) => n.regret > 1e-6).length,
    [orderNodes]
  );

  const avgRegret = useMemo(() => {
    const assigned = orderNodes.filter((n) => n.assigned);
    if (assigned.length === 0) return 0;
    return assigned.reduce((s, n) => s + n.regret, 0) / assigned.length;
  }, [orderNodes]);

  const focusedNode = focusOrderId
    ? orderNodes.find((n) => n.order.order_id === focusOrderId)
    : undefined;

  return (
    <div className="space-y-3">
      {/* Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Chế độ không gian chi phí">
          <button
            type="button"
            role="tab"
            aria-selected={effectiveMode === 'primary'}
            onClick={() => setViewMode('primary')}
            className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
              effectiveMode === 'primary' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Phân bổ {algorithmLabel}
          </button>
          {hasCompare && (
            <button
              type="button"
              role="tab"
              aria-selected={effectiveMode === 'compare'}
              onClick={() => setViewMode('compare')}
              className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                effectiveMode === 'compare' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              So với {compareLabel}
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={effectiveMode === 'tension'}
            onClick={() => setViewMode('tension')}
            className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
              effectiveMode === 'tension' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Lực căng Regret ({tensionOrdersCount})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            Regret TB: <strong className="font-mono text-slate-800">{formatCost(avgRegret)}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {tensionOrdersCount}/{dataset.orders.length} đơn bị kéo khỏi kho rẻ nhất
          </span>
        </div>
      </div>

      {/* Main Spatial Canvas */}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-b from-slate-50 via-white to-slate-50/70">
        <svg
          viewBox={`0 0 ${sizeW} ${sizeH}`}
          className="h-auto w-full min-w-[640px] select-none"
          role="img"
          aria-label="Không gian lực chi phí vận chuyển thể hiện vị trí tương đối giữa đơn hàng và kho"
          onClick={(e) => {
            if ((e.target as SVGElement).tagName === 'svg') setSelectedOrder(null);
          }}
        >
          {/* Subtle concentric reference rings */}
          {[0.33, 0.66, 1].map((scale) => (
            <ellipse
              key={scale}
              cx={cx}
              cy={cy}
              rx={rx * scale}
              ry={ry * scale}
              fill="none"
              stroke="#E2E8F0"
              strokeDasharray={scale === 1 ? '4 4' : '2 6'}
              strokeWidth={1}
            />
          ))}

          {/* Crosshair guide */}
          <line x1={cx - rx} y1={cy} x2={cx + rx} y2={cy} stroke="#F1F5F9" strokeWidth={1} />
          <line x1={cx} y1={cy - ry} x2={cx} y2={cy + ry} stroke="#F1F5F9" strokeWidth={1} />

          {/* Allocation tethers */}
          {orderNodes.map((n) => {
            if (!n.assigned) return null;
            const wc = whCoords.get(n.assigned.warehouse_id);
            if (!wc) return null;

            const isFocused = focusOrderId === n.order.order_id || hoveredWh === n.assigned.warehouse_id;
            const hasFocus = focusOrderId !== null || hoveredWh !== null;
            const tensionRatio = n.regret / maxRegret;

            const strokeColor =
              effectiveMode === 'tension'
                ? n.regret <= 1e-6
                  ? '#CBD5E1'
                  : tensionRatio > 0.55
                  ? '#DC2626'
                  : '#D97706'
                : whColorMap.get(n.assigned.warehouse_id) ?? '#2563EB';

            const opacity = hasFocus
              ? isFocused
                ? 0.95
                : 0.08
              : effectiveMode === 'tension'
              ? n.regret <= 1e-6
                ? 0.25
                : 0.82
              : 0.42;

            const sw = isFocused ? 2.6 : effectiveMode === 'tension' && n.regret > 1e-6 ? 1.8 + tensionRatio * 1.4 : 1.3;

            return (
              <line
                key={`tether-${n.order.order_id}`}
                x1={n.x}
                y1={n.y}
                x2={wc.x}
                y2={wc.y}
                stroke={strokeColor}
                strokeWidth={sw}
                strokeOpacity={opacity}
                strokeDasharray={effectiveMode === 'tension' && n.regret > 1e-6 ? '5 3' : undefined}
                style={{ transition: 'stroke-opacity 150ms ease, stroke-width 150ms ease' }}
              />
            );
          })}

          {/* Highlight the single biggest tradeoff tether even before hovering */}
          {!focusOrderId &&
            !hoveredWh &&
            (() => {
              const worst = orderNodes
                .filter((n) => n.assigned && n.regret > 1e-6)
                .sort((a, b) => b.regret - a.regret)[0];
              if (!worst || !worst.assigned) return null;
              const wc = whCoords.get(worst.assigned.warehouse_id);
              if (!wc) return null;
              const mx = (worst.x + wc.x) / 2;
              const my = (worst.y + wc.y) / 2;
              return (
                <g transform={`translate(${mx}, ${my})`} className="pointer-events-none">
                  <rect x={-48} y={-10} width={96} height={20} rx={5} fill="#FFFBEB" stroke="#F59E0B" strokeWidth={1} />
                  <text textAnchor="middle" y={3.5} fontSize={9.5} fontWeight={600} fontFamily="JetBrains Mono, monospace" fill="#B45309">
                    Δ +{formatCost(worst.regret)}
                  </text>
                </g>
              );
            })()}

          {/* When focusing a specific order, draw dashed cost rays to all OTHER warehouses */}
          {focusedNode &&
            Object.entries(focusedNode.order.shipping_costs).map(([wid, cost]) => {
              if (focusedNode.assigned?.warehouse_id === wid) return null;
              const wc = whCoords.get(wid);
              if (!wc) return null;
              const mx = (focusedNode.x + wc.x) / 2;
              const my = (focusedNode.y + wc.y) / 2;
              const isCheapest = wid === focusedNode.cheapestWh;
              return (
                <g key={`ray-${wid}`}>
                  <line
                    x1={focusedNode.x}
                    y1={focusedNode.y}
                    x2={wc.x}
                    y2={wc.y}
                    stroke={isCheapest ? '#16A34A' : '#94A3B8'}
                    strokeWidth={isCheapest ? 2 : 1.2}
                    strokeDasharray="4 4"
                    strokeOpacity={0.85}
                  />
                  <g transform={`translate(${mx}, ${my})`}>
                    <rect
                      x={-26}
                      y={-9}
                      width={52}
                      height={18}
                      rx={4}
                      fill="#FFFFFF"
                      stroke={isCheapest ? '#86EFAC' : '#CBD5E1'}
                    />
                    <text
                      textAnchor="middle"
                      y={3.5}
                      fontSize={9.5}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, monospace"
                      fill={isCheapest ? '#15803D' : '#475569'}
                    >
                      {formatCost(cost)}
                    </text>
                  </g>
                </g>
              );
            })}

          {/* Order Nodes inside the cost ring */}
          {orderNodes.map((n) => {
            const isFocused = focusOrderId === n.order.order_id;
            const isSameWh = hoveredWh !== null && n.assigned?.warehouse_id === hoveredWh;
            const hasFocus = focusOrderId !== null || hoveredWh !== null;
            const dimmed = hasFocus && !isFocused && !isSameWh;

            const fillColor =
              effectiveMode === 'tension'
                ? n.regret <= 1e-6
                  ? '#94A3B8'
                  : n.regret / maxRegret > 0.55
                  ? '#DC2626'
                  : '#D97706'
                : n.assigned
                ? whColorMap.get(n.assigned.warehouse_id) ?? '#2563EB'
                : '#DC2626';

            const r = isFocused
              ? 8
              : effectiveMode === 'tension' && n.regret > 1e-6
              ? 5.5 + (n.regret / maxRegret) * 3.5
              : 5;

            return (
              <g
                key={n.order.order_id}
                transform={`translate(${n.x}, ${n.y})`}
                opacity={dimmed ? 0.25 : 1}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredOrder(n.order.order_id)}
                onMouseLeave={() => setHoveredOrder(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (selectedOrder === n.order.order_id) {
                    onSelectOrder?.(n.order.order_id);
                  } else {
                    setSelectedOrder(n.order.order_id);
                  }
                }}
                style={{ transition: 'opacity 150ms ease' }}
              >
                {n.isDiff && effectiveMode !== 'tension' && (
                  <circle r={r + 3.5} fill="none" stroke="#16A34A" strokeWidth={1.5} strokeOpacity={0.8} />
                )}
                <circle
                  r={r}
                  fill={fillColor}
                  stroke="#FFFFFF"
                  strokeWidth={isFocused ? 2.5 : 1.5}
                />
                {(isFocused || dataset.orders.length <= 24) && (
                  <text
                    y={-r - 4}
                    textAnchor="middle"
                    fontSize={isFocused ? 10 : 8.5}
                    fontWeight={isFocused ? 700 : 500}
                    fontFamily="JetBrains Mono, monospace"
                    fill={isFocused ? '#0F172A' : '#475569'}
                  >
                    {n.order.order_id.replace('ORD-', '#')}
                  </text>
                )}
              </g>
            );
          })}

          {/* Warehouse Hub Nodes on the outer ring */}
          {sortedWarehouses.map((w) => {
            const wc = whCoords.get(w.warehouse_id)!;
            const load = whLoadMap.get(w.warehouse_id) ?? 0;
            const cap = w.capacity_orders;
            const pct = cap > 0 ? Math.min(100, (load / cap) * 100) : 0;
            const color = whColorMap.get(w.warehouse_id) ?? '#2563EB';
            const isFull = cap > 0 && load >= cap;
            const isActive = hoveredWh === w.warehouse_id || focusedNode?.assigned?.warehouse_id === w.warehouse_id;
            const circ = 2 * Math.PI * 22;
            const dashOffset = circ * (1 - pct / 100);

            return (
              <g
                key={w.warehouse_id}
                transform={`translate(${wc.x}, ${wc.y})`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredWh(w.warehouse_id)}
                onMouseLeave={() => setHoveredWh(null)}
                onClick={() => onSelectWarehouse?.(w.warehouse_id)}
              >
                {/* Radial capacity gauge ring */}
                <circle r={26} fill="#FFFFFF" stroke="#E2E8F0" strokeWidth={1} />
                <circle
                  r={22}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth={4.5}
                />
                <circle
                  r={22}
                  fill="none"
                  stroke={isFull ? '#DC2626' : color}
                  strokeWidth={4.5}
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90)"
                />
                <text
                  textAnchor="middle"
                  y={-1}
                  fontSize={10}
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#0F172A"
                >
                  {w.warehouse_id}
                </text>
                <text
                  textAnchor="middle"
                  y={10}
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                  fill={isFull ? '#DC2626' : '#64748B'}
                >
                  {load}/{cap}
                </text>
                {isActive && (
                  <g transform={`translate(0, ${wc.y < cy ? -38 : 42})`}>
                    <rect x={-52} y={-10} width={104} height={20} rx={5} fill="#0F172A" />
                    <text textAnchor="middle" y={3.5} fontSize={9.5} fill="#FFFFFF">
                      {w.name.slice(0, 14)} · {formatPercent(pct, 0)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* Honest methodology note */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-white px-4 py-2 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            Vị trí các đơn được tính toán từ ma trận chi phí thực tế (không phải bản đồ địa lý): càng gần kho nào nghĩa là chi phí tuyến đến kho đó càng rẻ.
          </span>
          {focusedNode ? (
            <span className="font-mono text-slate-800 tabular-nums">
              <strong>{focusedNode.order.order_id}</strong>
              {focusedNode.assigned ? (
                <>
                  {' '}→ <span className="text-blue-700 font-semibold">{focusedNode.assigned.warehouse_id}</span> ({formatCost(focusedNode.assigned.shipping_cost)})
                  {focusedNode.regret > 0 && (
                    <span className="text-amber-700"> · Regret +{formatCost(focusedNode.regret)}</span>
                  )}
                </>
              ) : (
                <span className="text-red-700"> · Chưa gán</span>
              )}
            </span>
          ) : (
            <span className="text-slate-400">
              {selectedOrder ? 'Nhấn lần nữa để mở chi tiết đơn' : 'Di chuột vào đơn để xem tia chi phí đến mọi kho'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
