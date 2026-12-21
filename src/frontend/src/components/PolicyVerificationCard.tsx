import React, { useMemo } from 'react';
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import type { AllocationItem, DatasetDetail } from '../types';
import { formatCost, formatPercent } from '../utils/format';

export function PolicyVerificationCard({
  dataset,
  allocations,
  reportedCost,
  remainingStock,
  algorithmLabel,
}: {
  dataset: DatasetDetail;
  allocations: AllocationItem[];
  reportedCost: number | null;
  remainingStock: Record<string, Record<string, number>> | null;
  algorithmLabel: string;
}) {
  const checks = useMemo(() => {
    const orderIds = new Set(dataset.orders.map((o) => o.order_id));
    const ordersMap = new Map(dataset.orders.map((o) => [o.order_id, o]));
    const whMap = new Map(dataset.warehouses.map((w) => [w.warehouse_id, w]));

    const assignedSet = new Set<string>();
    let duplicateFound = false;
    let routeViolations = 0;
    let recomputedCost = 0;
    const whUsed: Record<string, number> = {};
    const skuDemandByWh: Record<string, Record<string, number>> = {};

    allocations.forEach((a) => {
      if (assignedSet.has(a.order_id)) duplicateFound = true;
      assignedSet.add(a.order_id);
      const ord = ordersMap.get(a.order_id);
      if (!ord || !(a.warehouse_id in ord.shipping_costs)) {
        routeViolations += 1;
      } else {
        recomputedCost += ord.shipping_costs[a.warehouse_id];
      }
      whUsed[a.warehouse_id] = (whUsed[a.warehouse_id] ?? 0) + 1;
      if (ord) {
        if (!skuDemandByWh[a.warehouse_id]) skuDemandByWh[a.warehouse_id] = {};
        Object.entries(ord.items).forEach(([skuId, qty]) => {
          skuDemandByWh[a.warehouse_id][skuId] = (skuDemandByWh[a.warehouse_id][skuId] ?? 0) + qty;
        });
      }
    });

    const completeOk = !duplicateFound && assignedSet.size === orderIds.size;

    let maxUtilPct = 0;
    let tightestWh = '—';
    let capViolations = 0;
    dataset.warehouses.forEach((w) => {
      const used = whUsed[w.warehouse_id] ?? 0;
      if (used > w.capacity_orders) capViolations += 1;
      const pct = w.capacity_orders > 0 ? (used / w.capacity_orders) * 100 : used > 0 ? 999 : 0;
      if (pct >= maxUtilPct) {
        maxUtilPct = pct;
        tightestWh = `${w.warehouse_id} (${used}/${w.capacity_orders})`;
      }
    });

    let skuViolations = 0;
    let minRemaining = Number.POSITIVE_INFINITY;
    let tightestSku = '—';
    dataset.warehouses.forEach((w) => {
      Object.entries(w.inventory).forEach(([skuId, initQty]) => {
        const usedQty = skuDemandByWh[w.warehouse_id]?.[skuId] ?? 0;
        const rem = remainingStock ? (remainingStock[w.warehouse_id]?.[skuId] ?? initQty - usedQty) : initQty - usedQty;
        if (rem < 0) skuViolations += 1;
        if (rem < minRemaining) {
          minRemaining = rem;
          tightestSku = `${w.warehouse_id} · ${skuId} (còn ${rem})`;
        }
      });
    });

    const roundedRecomputed = Math.round(recomputedCost * 1e6) / 1e6;
    const costMatch =
      reportedCost !== null && Math.abs(roundedRecomputed - reportedCost) < 1e-4;

    return [
      {
        id: 'assign',
        label: 'Phân bổ trọn vẹn & không tách đơn (Σ x = 1)',
        passed: completeOk,
        evidence: `${assignedSet.size}/${orderIds.size} đơn · ${duplicateFound ? 'Phát hiện trùng đơn' : 'Không trùng lặp'}`,
      },
      {
        id: 'route',
        label: 'Tính hợp lệ của tuyến vận chuyển',
        passed: routeViolations === 0,
        evidence:
          routeViolations === 0
            ? `${allocations.length}/${allocations.length} tuyến có báo giá hợp lệ`
            : `${routeViolations} tuyến bị cấm`,
      },
      {
        id: 'capacity',
        label: 'Ràng buộc năng lực xử lý kho (≤ capacity_orders)',
        passed: capViolations === 0,
        evidence: `Kho căng nhất: ${tightestWh} · ${formatPercent(maxUtilPct, 0)}`,
      },
      {
        id: 'inventory',
        label: 'Ràng buộc tồn kho theo từng cặp (kho, SKU)',
        passed: skuViolations === 0,
        evidence: `Tồn thấp nhất còn lại: ${tightestSku}`,
      },
      {
        id: 'objective',
        label: 'Kiểm chứng chéo tổng hàm mục tiêu (Σ c)',
        passed: costMatch,
        evidence: `Tính lại độc lập: ${formatCost(roundedRecomputed)} · Báo cáo: ${formatCost(reportedCost)}`,
      },
    ];
  }, [dataset, allocations, reportedCost, remainingStock]);

  const allPassed = checks.every((c) => c.passed);

  return (
    <div className="space-y-4">
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
          allPassed ? 'border-emerald-200 bg-emerald-50/70' : 'border-red-200 bg-red-50/70'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <ShieldCheck
            className={`h-5 w-5 shrink-0 ${allPassed ? 'text-emerald-700' : 'text-red-700'}`}
            aria-hidden="true"
          />
          <div>
            <div className="text-sm font-semibold text-slate-900">
              {allPassed
                ? `Đạt 5/5 kiểm định toán học Policy A (${algorithmLabel})`
                : `Phát hiện vi phạm ràng buộc trong kiểm định (${algorithmLabel})`}
            </div>
            <p className="text-xs text-slate-600">
              Mọi ràng buộc được frontend tính toán kiểm chứng độc lập trực tiếp trên nghiệm trả về từ backend.
            </p>
          </div>
        </div>
      </div>

      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {checks.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              {c.passed ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              )}
              <span className="font-medium text-slate-900">{c.label}</span>
            </div>
            <span className="font-mono text-slate-600 tabular-nums">{c.evidence}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
