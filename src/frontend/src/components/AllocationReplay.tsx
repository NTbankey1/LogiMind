import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AllocationItem, CompareBranch, DatasetDetail, RunPayload } from '../types';
import { formatCost, formatPercent } from '../utils/format';

type AnyRun = RunPayload | CompareBranch;

/**
 * Interactive Step-by-Step Decision Replay Studio.
 * Plays back real Baseline Greedy vs real HiGHS MILP assignments sequentially across
 * every order in the dataset, revealing warehouse capacity gauges filling up, stock
 * depleting, MILP strategic tradeoffs ("nhường chỗ"), and the exact order where
 * Greedy stalls on tight instances like `sample-large` (ORD-058).
 */
export function AllocationReplay({
  dataset,
  baseline,
  milp,
  onInspectOrder,
}: {
  dataset: DatasetDetail;
  baseline: AnyRun | null;
  milp: AnyRun | null;
  onInspectOrder?: (orderId: string) => void;
}) {
  const sortedOrders = useMemo(
    () => [...dataset.orders].sort((a, b) => a.order_id.localeCompare(b.order_id)),
    [dataset.orders]
  );

  const sortedWarehouses = useMemo(
    () => [...dataset.warehouses].sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id)),
    [dataset.warehouses]
  );

  const totalSteps = sortedOrders.length;
  const [step, setStep] = useState<number>(Math.min(1, totalSteps));
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState<number>(480);

  // Reset cleanly when dataset changes
  useEffect(() => {
    setPlaying(false);
    setStep(Math.min(1, totalSteps));
  }, [dataset.dataset_id, totalSteps]);

  // Playback timer
  useEffect(() => {
    if (!playing) return;
    if (step >= totalSteps) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStep((s) => Math.min(totalSteps, s + 1));
    }, speedMs);
    return () => window.clearTimeout(timer);
  }, [playing, step, totalSteps, speedMs]);

  // Build ordered lookup maps using real allocations OR real temporary_assignments when Baseline stalled
  const baseAllocMap = useMemo(() => {
    const map = new Map<string, { warehouse_id: string; shipping_cost: number; temp?: boolean }>();
    if (!baseline) return map;
    if (baseline.allocations.length > 0) {
      baseline.allocations.forEach((a: AllocationItem) => {
        map.set(a.order_id, { warehouse_id: a.warehouse_id, shipping_cost: a.shipping_cost });
      });
    } else if (baseline.diagnostics.temporary_assignments) {
      Object.entries(baseline.diagnostics.temporary_assignments).forEach(([oid, wid]) => {
        const ord = dataset.orders.find((o) => o.order_id === oid);
        map.set(oid, {
          warehouse_id: wid,
          shipping_cost: ord?.shipping_costs[wid] ?? 0,
          temp: true,
        });
      });
    }
    return map;
  }, [baseline, dataset.orders]);

  const milpAllocMap = useMemo(() => {
    const map = new Map<string, AllocationItem>();
    milp?.allocations.forEach((a) => map.set(a.order_id, a));
    return map;
  }, [milp]);

  const failedOrderId = baseline?.diagnostics.failed_order_id ?? null;

  // Replay simulation state up to `step`
  const frame = useMemo(() => {
    const baseUsed = new Map<string, number>();
    const milpUsed = new Map<string, number>();
    sortedWarehouses.forEach((w) => {
      baseUsed.set(w.warehouse_id, 0);
      milpUsed.set(w.warehouse_id, 0);
    });

    let baseCost = 0;
    let milpCost = 0;
    let baseAssigned = 0;
    let milpAssigned = 0;
    let baseStalledAt: string | null = null;
    let divergenceCount = 0;

    const visibleOrders = sortedOrders.slice(0, step);
    visibleOrders.forEach((o) => {
      const b = baseAllocMap.get(o.order_id);
      const m = milpAllocMap.get(o.order_id);

      if (!baseStalledAt) {
        if (failedOrderId && o.order_id === failedOrderId) {
          baseStalledAt = o.order_id;
        } else if (b) {
          baseUsed.set(b.warehouse_id, (baseUsed.get(b.warehouse_id) ?? 0) + 1);
          baseCost += b.shipping_cost;
          baseAssigned += 1;
        }
      }

      if (m) {
        milpUsed.set(m.warehouse_id, (milpUsed.get(m.warehouse_id) ?? 0) + 1);
        milpCost += m.shipping_cost;
        milpAssigned += 1;
      }

      if (b && m && !baseStalledAt && b.warehouse_id !== m.warehouse_id) {
        divergenceCount += 1;
      }
    });

    const currentOrder = sortedOrders[Math.max(0, step - 1)];
    const curBase = currentOrder ? baseAllocMap.get(currentOrder.order_id) : undefined;
    const curMilp = currentOrder ? milpAllocMap.get(currentOrder.order_id) : undefined;
    const isDivergentNow = !!curBase && !!curMilp && !baseStalledAt && curBase.warehouse_id !== curMilp.warehouse_id;
    const isStallNow = !!currentOrder && failedOrderId === currentOrder.order_id;

    // Live cumulative race curve up to current step
    const raceData: Array<{ step: number; order: string; baseline: number | null; milp: number | null }> = [];
    let rb = 0;
    let rm = 0;
    let stalled = false;
    sortedOrders.forEach((o, i) => {
      if (i >= step) return;
      const b = baseAllocMap.get(o.order_id);
      const m = milpAllocMap.get(o.order_id);
      if (!stalled) {
        if (failedOrderId && o.order_id === failedOrderId) {
          stalled = true;
        } else if (b) {
          rb += b.shipping_cost;
        }
      }
      if (m) rm += m.shipping_cost;
      raceData.push({
        step: i + 1,
        order: o.order_id.replace('ORD-', '#'),
        baseline: !stalled && b ? Math.round(rb * 100) / 100 : null,
        milp: m ? Math.round(rm * 100) / 100 : null,
      });
    });

    const stallPoint = raceData.find((_, idx) => sortedOrders[idx]?.order_id === failedOrderId) ?? null;

    return {
      baseUsed,
      milpUsed,
      baseCost: Math.round(baseCost * 100) / 100,
      milpCost: Math.round(milpCost * 100) / 100,
      baseAssigned,
      milpAssigned,
      baseStalledAt,
      divergenceCount,
      currentOrder,
      curBase,
      curMilp,
      isDivergentNow,
      isStallNow,
      raceData,
      stallPoint,
    };
  }, [step, sortedOrders, sortedWarehouses, baseAllocMap, milpAllocMap, failedOrderId]);

  const gap = frame.baseStalledAt ? null : Math.round((frame.baseCost - frame.milpCost) * 100) / 100;

  // Keyframe markers for the scrubber (where Baseline diverges from MILP or stalls)
  const keyMarkers = useMemo(() => {
    const marks: Array<{ idx: number; kind: 'div' | 'stall'; orderId: string }> = [];
    sortedOrders.forEach((o, i) => {
      if (failedOrderId && o.order_id === failedOrderId) {
        marks.push({ idx: i + 1, kind: 'stall', orderId: o.order_id });
        return;
      }
      const b = baseAllocMap.get(o.order_id);
      const m = milpAllocMap.get(o.order_id);
      if (b && m && b.warehouse_id !== m.warehouse_id) {
        marks.push({ idx: i + 1, kind: 'div', orderId: o.order_id });
      }
    });
    return marks;
  }, [sortedOrders, baseAllocMap, milpAllocMap, failedOrderId]);

  const nextKeyFrame = keyMarkers.find((m) => m.idx > step);

  return (
    <div className="space-y-5">
      {/* Transport Controls & Synchronized Timeline */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setStep(1);
              }}
              aria-label="Quay về đơn đầu tiên"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={step <= 1}
              onClick={() => {
                setPlaying(false);
                setStep((s) => Math.max(1, s - 1));
              }}
              aria-label="Lùi 1 đơn"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              <SkipBack className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (step >= totalSteps) setStep(1);
                setPlaying((p) => !p);
              }}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
            >
              {playing ? (
                <>
                  <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Tạm dừng
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  {step >= totalSteps ? 'Phát lại' : 'Phát từng bước'}
                </>
              )}
            </button>
            <button
              type="button"
              disabled={step >= totalSteps}
              onClick={() => {
                setPlaying(false);
                setStep((s) => Math.min(totalSteps, s + 1));
              }}
              aria-label="Tiến 1 đơn"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>

            {nextKeyFrame && (
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setStep(nextKeyFrame.idx);
                }}
                className="ml-1 inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700 whitespace-nowrap"
              >
                {nextKeyFrame.kind === 'stall' ? 'Nhảy tới điểm tắc' : 'Nhảy tới điểm rẽ nhánh'} ({nextKeyFrame.orderId})
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>Tốc độ:</span>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
              {[
                { label: '0,5×', ms: 900 },
                { label: '1×', ms: 480 },
                { label: '2×', ms: 200 },
                { label: '4×', ms: 90 },
              ].map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setSpeedMs(s.ms)}
                  className={`rounded-md px-2 py-1 font-mono text-[11px] font-medium ${
                    speedMs === s.ms ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scrubber with divergence / stall ticks */}
        <div className="space-y-2">
          <div className="relative pt-2">
            <input
              type="range"
              min={1}
              max={Math.max(1, totalSteps)}
              value={step}
              aria-label="Thanh tua tiến trình phân bổ đơn hàng"
              onChange={(e) => {
                setPlaying(false);
                setStep(Number(e.target.value));
              }}
              className="h-2 w-full cursor-pointer accent-blue-600"
            />
            <div className="pointer-events-none relative h-2 w-full">
              {keyMarkers.map((m) => (
                <span
                  key={`${m.kind}-${m.orderId}`}
                  style={{ left: `${((m.idx - 1) / Math.max(1, totalSteps - 1)) * 100}%` }}
                  className={`absolute top-0 h-2 w-1 -translate-x-1/2 rounded-full ${
                    m.kind === 'stall' ? 'bg-red-600' : 'bg-emerald-500'
                  }`}
                  title={m.kind === 'stall' ? `Baseline tắc tại ${m.orderId}` : `Rẽ nhánh tại ${m.orderId}`}
                />
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
            <span>
              Đơn hiện tại: <strong className="font-mono text-slate-900">{frame.currentOrder?.order_id ?? '—'}</strong> ({step}/{totalSteps})
            </span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                Điểm MILP chọn khác Greedy ({frame.divergenceCount})
              </span>
              {failedOrderId && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-red-600" aria-hidden="true" />
                  Baseline tắc tại {failedOrderId}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live Spotlight Banner for the Current Order */}
      {frame.currentOrder && (
        <div
          className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border px-5 py-3.5 text-xs transition-colors ${
            frame.isStallNow
              ? 'border-red-200 bg-red-50 text-red-900'
              : frame.isDivergentNow
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {frame.isStallNow ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            ) : frame.isDivergentNow ? (
              <ArrowRightLeft className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            )}
            <button
              type="button"
              onClick={() => onInspectOrder?.(frame.currentOrder!.order_id)}
              className="font-mono text-sm font-bold text-blue-700 hover:underline"
            >
              {frame.currentOrder.order_id}
            </button>
            <span className="text-slate-500">
              {Object.entries(frame.currentOrder.items).map(([k, v]) => `${k} ×${v}`).join(', ')}
            </span>
          </div>

          <div className="font-medium">
            {frame.isStallNow ? (
              <span>
                Bẫy Greedy: toàn bộ kho đủ tồn cho {frame.currentOrder.order_id} đã cạn năng lực hoặc hết hàng do các quyết định trước đó. MILP tránh được điểm tắc này!
              </span>
            ) : frame.isDivergentNow && frame.curBase && frame.curMilp ? (
              <span>
                Rẽ nhánh chiến lược: Baseline chọn <strong className="font-mono">{frame.curBase.warehouse_id}</strong> ({formatCost(frame.curBase.shipping_cost)}) — MILP chọn{' '}
                <strong className="font-mono">{frame.curMilp.warehouse_id}</strong> ({formatCost(frame.curMilp.shipping_cost)})
                {frame.curMilp.shipping_cost > frame.curBase.shipping_cost
                  ? ' (nhường kho rẻ để lợi toàn cục)'
                  : ' (tiết kiệm ngay)'}
              </span>
            ) : frame.curMilp ? (
              <span>
                Cả hai thuật toán thống nhất gán vào kho <strong className="font-mono">{frame.curMilp.warehouse_id}</strong> ({formatCost(frame.curMilp.shipping_cost)}).
              </span>
            ) : (
              <span>Chưa có phương án gán hợp lệ cho đơn này.</span>
            )}
          </div>
        </div>
      )}

      {/* Live Synchronized Cost Race Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Đường đua chi phí tích lũy theo thời gian thực</h4>
            <p className="text-xs text-slate-500">Đường nét đứt (Greedy) vs đường xanh liền (MILP) khi lần lượt duyệt qua từng đơn</p>
          </div>
          {gap !== null && (
            <span className={`font-mono text-xs font-semibold tabular-nums ${gap >= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
              {gap >= 0 ? `MILP dẫn trước −${formatCost(gap)}` : `Baseline dẫn tạm ${formatCost(Math.abs(gap))}`}
            </span>
          )}
        </div>
        <div className="h-[190px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={frame.raceData} margin={{ top: 8, right: 16, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis dataKey="order" tick={{ fontSize: 10, fill: '#64748B' }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 10, fill: '#64748B' }} />
              <Tooltip
                contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                formatter={(v, name) => [
                  formatCost(Number(v)),
                  name === 'milp' ? 'MILP (HiGHS)' : 'Baseline (Greedy)',
                ]}
              />
              <Legend
                wrapperStyle={{ fontSize: 11 }}
                formatter={(v) => (v === 'milp' ? 'MILP (HiGHS)' : 'Baseline (Greedy)')}
              />
              <Line
                type="monotone"
                dataKey="baseline"
                stroke="#64748B"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="milp"
                stroke="#2563EB"
                strokeWidth={2.5}
                dot={false}
                isAnimationActive={false}
              />
              {frame.stallPoint && frame.raceData.length > 0 && (
                <ReferenceDot
                  x={frame.raceData[frame.raceData.length - 1]?.order}
                  y={frame.milpCost}
                  r={5}
                  fill="#DC2626"
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Synchronized Side-by-Side Vertical Fluid Tank Columns */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Baseline Lane */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Baseline (Greedy Heuristic)</h4>
              <p className="text-xs text-slate-500">Chọn kho rẻ nhất còn trống ngay lúc duyệt đơn</p>
            </div>
            <div className="text-right tabular-nums">
              <div className={`font-mono text-lg font-bold ${frame.baseStalledAt ? 'text-red-700' : 'text-slate-800'}`}>
                {frame.baseStalledAt ? 'Tắc nghẽn' : formatCost(frame.baseCost)}
              </div>
              <div className="text-[11px] text-slate-500">
                {frame.baseAssigned}/{step} đơn đã gán tạm
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {sortedWarehouses.map((w) => {
              const used = frame.baseUsed.get(w.warehouse_id) ?? 0;
              const pct = w.capacity_orders > 0 ? Math.min(100, (used / w.capacity_orders) * 100) : 0;
              const isJustPicked = !frame.baseStalledAt && frame.curBase?.warehouse_id === w.warehouse_id;
              const isFull = w.capacity_orders > 0 && used >= w.capacity_orders;
              return (
                <div
                  key={w.warehouse_id}
                  className={`flex flex-col items-center rounded-lg border p-2.5 transition-colors ${
                    isJustPicked ? 'border-slate-800 bg-slate-50' : 'border-slate-100 bg-slate-50/40'
                  }`}
                >
                  <div className="relative flex h-24 w-full items-end overflow-hidden rounded-md bg-slate-200/70">
                    <div
                      className={`w-full transition-all duration-300 ${
                        isFull ? 'bg-red-500' : isJustPicked ? 'bg-slate-800' : 'bg-slate-500'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                    <span
                      className={`absolute inset-x-0 bottom-1.5 text-center font-mono text-[10px] font-bold tabular-nums ${
                        pct >= 28 ? 'text-white' : 'text-slate-700'
                      }`}
                    >
                      {formatPercent(pct, 0)}
                    </span>
                  </div>
                  <div className="mt-2 font-mono text-xs font-semibold text-slate-900">{w.warehouse_id}</div>
                  <div className={`font-mono text-[10px] tabular-nums ${isFull ? 'font-semibold text-red-700' : 'text-slate-500'}`}>
                    {used}/{w.capacity_orders} đơn
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* MILP Lane */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">MILP (HiGHS Toàn cục)</h4>
              <p className="text-xs text-slate-500">Điều phối tối ưu tổng chi phí cho toàn bộ đơn</p>
            </div>
            <div className="text-right tabular-nums">
              <div className="font-mono text-lg font-bold text-blue-700">
                {milp && milp.allocations.length > 0 ? formatCost(frame.milpCost) : 'Vô nghiệm'}
              </div>
              <div className="text-[11px] font-medium text-emerald-700">
                {gap !== null && gap > 0
                  ? `Đang tiết kiệm −${formatCost(gap)}`
                  : gap !== null && gap < 0
                  ? `Chấp nhận +${formatCost(Math.abs(gap))} (tạm thời)`
                  : frame.baseStalledAt
                  ? 'Vượt qua điểm tắc!'
                  : `${frame.milpAssigned}/${step} đơn`}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {sortedWarehouses.map((w) => {
              const used = frame.milpUsed.get(w.warehouse_id) ?? 0;
              const pct = w.capacity_orders > 0 ? Math.min(100, (used / w.capacity_orders) * 100) : 0;
              const isJustPicked = frame.curMilp?.warehouse_id === w.warehouse_id;
              const isFull = w.capacity_orders > 0 && used >= w.capacity_orders;
              return (
                <div
                  key={w.warehouse_id}
                  className={`flex flex-col items-center rounded-lg border p-2.5 transition-colors ${
                    frame.isDivergentNow && isJustPicked
                      ? 'border-emerald-500 bg-emerald-50/50'
                      : isJustPicked
                      ? 'border-blue-500 bg-blue-50/40'
                      : 'border-slate-100 bg-slate-50/40'
                  }`}
                >
                  <div className="relative flex h-24 w-full items-end overflow-hidden rounded-md bg-slate-200/70">
                    <div
                      className={`w-full transition-all duration-300 ${
                        frame.isDivergentNow && isJustPicked
                          ? 'bg-emerald-500'
                          : isFull
                          ? 'bg-amber-500'
                          : 'bg-blue-600'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                    <span
                      className={`absolute inset-x-0 bottom-1.5 text-center font-mono text-[10px] font-bold tabular-nums ${
                        pct >= 28 ? 'text-white' : 'text-slate-700'
                      }`}
                    >
                      {formatPercent(pct, 0)}
                    </span>
                  </div>
                  <div className="mt-2 font-mono text-xs font-semibold text-slate-900">{w.warehouse_id}</div>
                  <div className={`font-mono text-[10px] tabular-nums ${isFull ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
                    {used}/{w.capacity_orders} đơn
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
