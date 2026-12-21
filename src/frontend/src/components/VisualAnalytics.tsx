import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AllocationItem, DatasetDetail } from '../types';
import { formatCost, formatInteger, formatPercent } from '../utils/format';

/**
 * Waterfall / Bridge visual comparing Baseline Greedy vs HiGHS MILP total cost.
 * Renders transparent spacer bars so the delta bar "floats" between the two totals.
 */
export function CostBridgeChart({
  baselineCost,
  milpCost,
}: {
  baselineCost: number;
  milpCost: number;
}) {
  const diff = Math.round((baselineCost - milpCost) * 100) / 100;
  const pct = baselineCost > 0 ? (diff / baselineCost) * 100 : 0;
  const isMilpBetter = diff > 0;
  const isTie = diff === 0;

  const data = useMemo(() => {
    const bridgeBase = isMilpBetter ? milpCost : baselineCost;
    const bridgeHeight = Math.abs(diff);
    return [
      {
        name: 'Baseline',
        spacer: 0,
        value: baselineCost,
        fill: '#64748B',
        rawLabel: formatCost(baselineCost),
        kind: 'total',
      },
      {
        name: isMilpBetter ? 'Tiết kiệm' : isTie ? 'Bằng nhau' : 'Tăng thêm',
        spacer: bridgeBase,
        value: bridgeHeight > 0 ? bridgeHeight : Math.max(baselineCost * 0.005, 0.2),
        fill: isMilpBetter ? '#16A34A' : isTie ? '#94A3B8' : '#DC2626',
        rawLabel: isTie ? '0' : `${isMilpBetter ? '−' : '+'}${formatCost(bridgeHeight)}`,
        kind: 'delta',
      },
      {
        name: 'MILP',
        spacer: 0,
        value: milpCost,
        fill: '#2563EB',
        rawLabel: formatCost(milpCost),
        kind: 'total',
      },
    ];
  }, [baselineCost, milpCost, diff, isMilpBetter, isTie]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        <span className="text-slate-500">
          Chênh lệch tuyệt đối:{' '}
          <strong className={isMilpBetter ? 'font-mono text-emerald-700' : isTie ? 'font-mono text-slate-700' : 'font-mono text-red-700'}>
            {isTie ? '0' : `${isMilpBetter ? '−' : '+'}${formatCost(Math.abs(diff))}`}
          </strong>
        </span>
        <span className="font-mono font-semibold text-slate-900">
          {isTie
            ? 'Hai phương án bằng chi phí'
            : isMilpBetter
            ? `MILP thấp hơn ${formatPercent(Math.abs(pct), 2)}`
            : `Baseline thấp hơn ${formatPercent(Math.abs(pct), 2)}`}
        </span>
      </div>

      <div className="h-[230px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 18, right: 16, left: -6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
            <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
            <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
            <Tooltip
              cursor={{ fill: 'rgba(148, 163, 184, 0.1)' }}
              contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
              formatter={(_val, name, props) => {
                if (name === 'spacer') return [null, null];
                return [props.payload.rawLabel, props.payload.name];
              }}
            />
            <Bar dataKey="spacer" stackId="bridge" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="value" stackId="bridge" radius={[6, 6, 0, 0]} maxBarSize={68}>
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/**
 * Grouped bar chart comparing total SKU demand vs total warehouse supply across the system.
 * Immediately highlights tight inventory or global shortages.
 */
export function SkuBalanceChart({ dataset }: { dataset: DatasetDetail }) {
  const data = useMemo(() => {
    const skuNameMap = new Map(dataset.skus.map((s) => [s.sku_id, s.name]));
    return dataset.constraint_preview.sku_balance.map((item) => ({
      sku: item.sku_id,
      name: skuNameMap.get(item.sku_id) ?? item.sku_id,
      demand: item.total_demand,
      supply: item.total_stock,
      shortage: item.shortage,
      coveragePct: item.total_demand > 0 ? Math.round((item.total_stock / item.total_demand) * 100) : 100,
    }));
  }, [dataset.constraint_preview, dataset.skus]);

  const shortageCount = data.filter((d) => d.shortage > 0).length;
  const tightCount = data.filter((d) => d.shortage === 0 && d.coveragePct <= 125).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
        <span>
          Tổng <strong className="font-mono text-slate-800">{data.length}</strong> SKU
          {shortageCount > 0 && (
            <>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <strong className="font-mono text-red-700">{shortageCount} SKU thiếu cung</strong>
            </>
          )}
          {shortageCount === 0 && tightCount > 0 && (
            <>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <strong className="font-mono text-amber-700">{tightCount} SKU sát ngưỡng (≤125%)</strong>
            </>
          )}
        </span>
        <span className="text-[11px] text-slate-400">So sánh tổng tồn toàn mạng vs nhu cầu đơn hàng</span>
      </div>

      <div className="h-[230px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }} barGap={3}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
            <XAxis dataKey="sku" tick={{ fontSize: 11, fill: '#475569' }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
            <Tooltip
              contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
              formatter={(value, name) => [
                `${formatInteger(Number(value))} đv`,
                name === 'demand' ? 'Tổng nhu cầu' : 'Tổng tồn kho',
              ]}
              labelFormatter={(label, payload) => {
                const row = payload?.[0]?.payload;
                return row ? `${label} — ${row.name} (đáp ứng ${row.coveragePct}%)` : String(label);
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: 12 }}
              formatter={(v) => (v === 'demand' ? 'Tổng nhu cầu' : 'Tổng tồn kho')}
            />
            <Bar dataKey="demand" fill="#64748B" radius={[4, 4, 0, 0]} maxBarSize={24} />
            <Bar dataKey="supply" radius={[4, 4, 0, 0]} maxBarSize={24}>
              {data.map((entry) => (
                <Cell
                  key={entry.sku}
                  fill={entry.shortage > 0 ? '#DC2626' : entry.coveragePct <= 125 ? '#D97706' : '#0D9488'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/**
 * Diverging bar chart showing the per-order cost delta (Baseline - MILP) for reassigned orders.
 * Green bars (>0) save money; amber bars (<0) deliberately accept a small local cost increase
 * so other orders can unlock larger global savings.
 */
export function OrderDeltaChart({
  baselineAllocations,
  milpAllocations,
  onSelectOrder,
}: {
  baselineAllocations: AllocationItem[];
  milpAllocations: AllocationItem[];
  onSelectOrder?: (orderId: string) => void;
}) {
  const data = useMemo(() => {
    const baseMap = new Map(baselineAllocations.map((a) => [a.order_id, a]));
    const rows: Array<{
      order_id: string;
      shortId: string;
      delta: number;
      baseWh: string;
      milpWh: string;
      baseCost: number;
      milpCost: number;
    }> = [];

    milpAllocations.forEach((m) => {
      const b = baseMap.get(m.order_id);
      if (b && b.warehouse_id !== m.warehouse_id) {
        const delta = Math.round((b.shipping_cost - m.shipping_cost) * 100) / 100;
        rows.push({
          order_id: m.order_id,
          shortId: m.order_id.replace('ORD-', '#'),
          delta,
          baseWh: b.warehouse_id,
          milpWh: m.warehouse_id,
          baseCost: b.shipping_cost,
          milpCost: m.shipping_cost,
        });
      }
    });

    return rows.sort((a, b) => b.delta - a.delta);
  }, [baselineAllocations, milpAllocations]);

  if (data.length === 0) return null;

  const netSavings = Math.round(data.reduce((s, d) => s + d.delta, 0) * 100) / 100;
  const gained = data.filter((d) => d.delta > 0).length;
  const traded = data.filter((d) => d.delta < 0).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
        <span>
          <strong className="font-mono text-emerald-700">{gained}</strong> đơn giảm chi phí
          <span className="mx-1.5" aria-hidden="true">·</span>
          <strong className="font-mono text-amber-700">{traded}</strong> đơn chấp nhận tăng nhẹ để tối ưu toàn cục
        </span>
        <span>
          Tổng ròng:{' '}
          <strong className={`font-mono ${netSavings >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
            {netSavings >= 0 ? `−${formatCost(netSavings)}` : `+${formatCost(Math.abs(netSavings))}`}
          </strong>
        </span>
      </div>

      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 12, right: 16, left: -8, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
            <XAxis dataKey="shortId" tick={{ fontSize: 11, fill: '#475569' }} />
            <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
            <ReferenceLine y={0} stroke="#64748B" strokeWidth={1} />
            <Tooltip
              cursor={{ fill: 'rgba(37, 99, 235, 0.06)' }}
              contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
              formatter={(value) => {
                const n = Number(value);
                return [
                  n > 0 ? `Tiết kiệm ${formatCost(n)}` : n < 0 ? `Tăng ${formatCost(Math.abs(n))}` : '0',
                  'Chênh lệch (B − M)',
                ];
              }}
              labelFormatter={(_label, payload) => {
                const row = payload?.[0]?.payload;
                return row
                  ? `${row.order_id}: ${row.baseWh} (${formatCost(row.baseCost)}) → ${row.milpWh} (${formatCost(row.milpCost)})`
                  : '';
              }}
            />
            <Bar
              dataKey="delta"
              radius={[4, 4, 0, 0]}
              maxBarSize={36}
              className="cursor-pointer"
              onClick={(entry) => {
                const orderId = (entry as unknown as { payload?: { order_id?: string }; order_id?: string })?.payload?.order_id
                  ?? (entry as unknown as { order_id?: string })?.order_id;
                if (orderId && onSelectOrder) onSelectOrder(orderId);
              }}
            >
              {data.map((entry) => (
                <Cell key={entry.order_id} fill={entry.delta >= 0 ? '#16A34A' : '#D97706'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
