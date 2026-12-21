import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Play,
  TrendingDown,
  Warehouse,
} from 'lucide-react';
import type { CompareResponse, DatasetDetail, NavPage, RunPayload } from '../types';
import {
  computeCostComparison,
  formatCost,
  formatDuration,
  formatPercent,
  formatTimestamp,
  getDatasetKindLabel,
  getDatasetOriginLabel,
  getUtilizationTone,
} from '../utils/format';
import { HERO_LOGISTICS_IMAGE, getWarehouseImage } from '../utils/media';
import {
  ChartContainer,
  EmptyState,
  StatusBadge,
  WarehouseUtilizationCard,
} from '../components/ui';
import { NetworkFlowMap } from '../components/NetworkFlowMap';
import { CostTopologyMap } from '../components/CostTopologyMap';
import {
  CostBridgeChart,
  OrderDeltaChart,
  SkuBalanceChart,
} from '../components/VisualAnalytics';

const QUICK_SCENARIOS = [
  { id: 'sample-medium', label: '20 đơn · 4 kho', title: 'Kịch bản chuẩn (MILP tiết kiệm 10,7%)' },
  { id: 'sample-large', label: '60 đơn · 8 kho', title: 'Quy mô lớn (Greedy tắc tại ORD-058)' },
  { id: 'sample-infeasible', label: 'Vô nghiệm', title: 'Thiếu tổng năng lực kho' },
  { id: 'edge-tight-capacity', label: 'Căng tải', title: 'Tất cả kho sát ngưỡng 100%' },
];

export function DashboardPage({
  dataset,
  compareResult,
  latestMilp,
  latestBaseline,
  running,
  onRunCompare,
  onNavigate,
  onOpenWarehouse,
  onInspectOrder,
  onSelectDataset,
}: {
  dataset: DatasetDetail;
  compareResult: CompareResponse | null;
  latestMilp: RunPayload | null;
  latestBaseline: RunPayload | null;
  running: boolean;
  onRunCompare: () => void;
  onNavigate: (page: NavPage) => void;
  onOpenWarehouse: (warehouseId: string) => void;
  onInspectOrder: (orderId: string) => void;
  onSelectDataset?: (datasetId: string) => void;
}) {
  const [stageMode, setStageMode] = useState<'flow' | 'topology'>('flow');

  const milpBranch = compareResult?.milp ?? latestMilp;
  const baseBranch = compareResult?.baseline ?? latestBaseline;

  const milpOk = !!milpBranch && (milpBranch.status === 'OPTIMAL' || milpBranch.status === 'FEASIBLE');
  const baseOk = !!baseBranch && (baseBranch.status === 'OPTIMAL' || baseBranch.status === 'FEASIBLE');

  const activeRun = useMemo(() => {
    if (milpOk) return { algorithm: 'MILP' as const, data: milpBranch! };
    if (baseOk) return { algorithm: 'BASELINE' as const, data: baseBranch! };
    if (milpBranch) return { algorithm: 'MILP' as const, data: milpBranch };
    if (baseBranch) return { algorithm: 'BASELINE' as const, data: baseBranch };
    return null;
  }, [milpOk, baseOk, milpBranch, baseBranch]);

  const totalOrders = dataset.orders.length;
  const hasFeasibleRun =
    !!activeRun && (activeRun.data.status === 'OPTIMAL' || activeRun.data.status === 'FEASIBLE');

  const assignedOrders = hasFeasibleRun ? activeRun.data.summary.assigned_orders : 0;
  const shippingCost = hasFeasibleRun ? activeRun.data.summary.shipping_cost : null;
  const solveTime = activeRun ? activeRun.data.summary.solve_time_seconds : null;

  const utilMap = useMemo(() => {
    const map = new Map<string, number>();
    if (hasFeasibleRun) {
      activeRun.data.warehouse_utilization.forEach((u) => {
        map.set(u.warehouse_id, u.used_capacity_orders);
      });
    }
    return map;
  }, [activeRun, hasFeasibleRun]);

  const sortedWarehouses = useMemo(
    () => [...dataset.warehouses].sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id)),
    [dataset.warehouses]
  );

  const totalCapacity = sortedWarehouses.reduce((sum, w) => sum + w.capacity_orders, 0);

  const costComp = computeCostComparison(
    baseOk ? baseBranch!.summary.shipping_cost : null,
    milpOk ? milpBranch!.summary.shipping_cost : null
  );

  const reassignedCount = useMemo(() => {
    if (!milpOk || !baseOk) return 0;
    const baseMap = new Map(baseBranch!.allocations.map((a) => [a.order_id, a.warehouse_id]));
    return milpBranch!.allocations.filter((a) => {
      const b = baseMap.get(a.order_id);
      return b && b !== a.warehouse_id;
    }).length;
  }, [milpOk, baseOk, milpBranch, baseBranch]);

  // Human-readable 1-sentence executive takeaway
  const executiveTakeaway = useMemo(() => {
    if (!activeRun) {
      return 'Chưa có lần chạy tối ưu nào cho bộ dữ liệu này. Nhấn "Chạy tối ưu" để xem kết quả so sánh trực tiếp.';
    }
    if (!hasFeasibleRun) {
      const capShort = dataset.constraint_preview.capacity_shortage;
      if (capShort > 0) {
        return `Không thể đáp ứng toàn bộ đơn hàng vì tổng năng lực kho đang thiếu ${capShort} chỗ xử lý.`;
      }
      if (dataset.constraint_preview.orders_without_eligible_warehouse.length > 0) {
        return `Có ${dataset.constraint_preview.orders_without_eligible_warehouse.length} đơn hàng không có bất kỳ kho nào đủ tuyến và tồn kho.`;
      }
      return 'Bộ giải đã chứng minh tổ hợp ràng buộc hiện tại không có lời giải khả thi theo Policy A.';
    }
    if (milpOk && !baseOk) {
      const failId = baseBranch?.diagnostics.failed_order_id;
      return failId
        ? `Thuật toán tham lam (Baseline) bị tắc tại ${failId}. Trong khi đó, MILP điều phối trọn vẹn ${assignedOrders}/${totalOrders} đơn với chi phí ${formatCost(shippingCost)}.`
        : `Baseline không tìm được lời giải hợp lệ, nhưng MILP đã giải thành công ${assignedOrders}/${totalOrders} đơn.`;
    }
    if (costComp.winner === 'MILP' && costComp.absDiff !== null) {
      return `MILP điều hướng lại ${reassignedCount} đơn so với Baseline để giảm tổng chi phí thêm ${formatCost(costComp.absDiff)} (${formatPercent(costComp.pctDiff ?? 0, 1)}).`;
    }
    if (costComp.winner === 'TIE') {
      return 'Baseline và MILP đạt cùng mức chi phí tối ưu trên bộ dữ liệu này.';
    }
    return `Đã phân bổ hoàn tất ${assignedOrders}/${totalOrders} đơn hàng qua ${sortedWarehouses.filter((w) => (utilMap.get(w.warehouse_id) ?? 0) > 0).length}/${sortedWarehouses.length} kho vận hành.`;
  }, [activeRun, hasFeasibleRun, dataset, milpOk, baseOk, baseBranch, assignedOrders, totalOrders, shippingCost, costComp, reassignedCount, sortedWarehouses, utilMap]);

  const maxCompareCost = Math.max(
    baseOk && baseBranch?.summary.shipping_cost ? baseBranch.summary.shipping_cost : 0,
    milpOk && milpBranch?.summary.shipping_cost ? milpBranch.summary.shipping_cost : 0,
    1
  );

  return (
    <div className="space-y-6">
      {/* Unified Executive Command Deck */}
      <section className="overflow-hidden rounded-2xl border border-slate-900/20 bg-[#090E1A] text-white shadow-[0_14px_40px_-20px_rgba(9,14,26,0.55)]">
        <div className="relative">
          <img
            src={HERO_LOGISTICS_IMAGE}
            alt="Trung tâm điều phối vận tải LogiMind"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-42"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#090E1A]/96 via-[#0D1528]/84 to-[#090E1A]/52" />
          <div className="hero-grid-overlay pointer-events-none absolute inset-0" />

          <div className="relative flex flex-col gap-5 p-6 sm:p-7 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span className="font-mono font-semibold text-blue-300">{dataset.dataset_id}</span>
                <span aria-hidden="true">·</span>
                <span>{getDatasetKindLabel(dataset.dataset_kind)}</span>
                <span aria-hidden="true">·</span>
                <span>{getDatasetOriginLabel(dataset)}</span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
                {dataset.name}
              </h2>
              <p className="max-w-xl text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                {executiveTakeaway}
              </p>

              {/* Inline Scenario Switcher */}
              {onSelectDataset && (
                <div className="flex flex-wrap items-center gap-1.5 pt-2" role="group" aria-label="Chọn nhanh kịch bản">
                  {QUICK_SCENARIOS.map((sc) => {
                    const active = dataset.dataset_id === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        title={sc.title}
                        onClick={() => onSelectDataset(sc.id)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-white text-slate-900'
                            : 'bg-white/10 text-slate-200 hover:bg-white/20'
                        }`}
                      >
                        {sc.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onRunCompare}
                disabled={running}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-gradient-to-b from-blue-500 to-blue-600 px-5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_6px_16px_-4px_rgba(37,99,235,0.55)] transition-all hover:from-blue-500 hover:to-blue-500 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                {running ? 'Đang giải...' : 'Chạy tối ưu'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('optimization')}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-4 text-xs font-medium text-white transition-colors hover:bg-white/15 whitespace-nowrap"
              >
                Mở phòng phân tích <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Single Integrated Metric Band (4 quiet hairline-separated metrics) */}
        <div className="grid grid-cols-2 divide-x divide-y divide-white/10 border-t border-white/10 bg-slate-950/65 lg:grid-cols-4 lg:divide-y-0">
          <div className="px-6 py-4">
            <div className="text-[11px] text-slate-400">Tổng chi phí tốt nhất</div>
            <div className="mt-1 flex items-baseline gap-2 tabular-nums">
              <span className="font-mono text-xl font-bold text-white">
                {shippingCost !== null ? formatCost(shippingCost) : 'N/A'}
              </span>
              {hasFeasibleRun && (
                <span className="text-[11px] text-slate-400">{activeRun?.algorithm}</span>
              )}
            </div>
          </div>

          <div className="px-6 py-4">
            <div className="text-[11px] text-slate-400">Lợi thế so với Baseline</div>
            <div className="mt-1 flex items-baseline gap-2 tabular-nums">
              <span
                className={`font-mono text-xl font-bold ${
                  costComp.winner === 'MILP'
                    ? 'text-emerald-400'
                    : costComp.winner === 'BASELINE'
                    ? 'text-red-400'
                    : 'text-white'
                }`}
              >
                {costComp.pctDiff !== null
                  ? `${costComp.pctDiff > 0 ? '−' : costComp.pctDiff < 0 ? '+' : ''}${formatPercent(Math.abs(costComp.pctDiff), 1)}`
                  : milpOk && !baseOk
                  ? 'Vượt điểm tắc'
                  : '—'}
              </span>
              {costComp.absDiff !== null && costComp.absDiff > 0 && (
                <span className="font-mono text-[11px] text-emerald-300/80">
                  (−{formatCost(costComp.absDiff)})
                </span>
              )}
            </div>
          </div>

          <div className="px-6 py-4">
            <div className="text-[11px] text-slate-400">Tiến độ hoàn thành đơn</div>
            <div className="mt-1 flex items-baseline gap-2 tabular-nums">
              <span className="font-mono text-xl font-bold text-white">
                {assignedOrders}/{totalOrders}
              </span>
              <span className="text-[11px] text-slate-400">
                NL kho: {totalCapacity} đơn
              </span>
            </div>
          </div>

          <div className="px-6 py-4">
            <div className="text-[11px] text-slate-400">Thời gian giải & Trạng thái</div>
            <div className="mt-1 flex items-center gap-2 tabular-nums">
              <span className="font-mono text-xl font-bold text-white">
                {solveTime !== null ? formatDuration(solveTime) : '—'}
              </span>
              {activeRun && <StatusBadge status={activeRun.data.status} compact />}
            </div>
          </div>
        </div>
      </section>

      {/* Primary Visual Stage (67% / 33% balanced split) */}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
        <ChartContainer
          title={stageMode === 'flow' ? 'Luồng phân bổ từ kho đến đơn hàng' : 'Vị trí chi phí tương đối (Cost Topology)'}
          subtitle={
            stageMode === 'flow'
              ? 'Chuyển giữa tuyến đơn lẻ, luồng gộp Sankey và chế độ khác biệt MILP vs Baseline'
              : 'Đơn hàng nằm gần kho rẻ nhất — dây nối dài báo hiệu ràng buộc năng lực hoặc tồn kho'
          }
          className="lg:col-span-8 flex flex-col"
          action={
            hasFeasibleRun && activeRun.data.allocations.length > 0 ? (
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Chuyển góc nhìn mạng lưới">
                <button
                  type="button"
                  role="tab"
                  aria-selected={stageMode === 'flow'}
                  onClick={() => setStageMode('flow')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    stageMode === 'flow' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sơ đồ luồng
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={stageMode === 'topology'}
                  onClick={() => setStageMode('topology')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    stageMode === 'topology' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Không gian chi phí
                </button>
              </div>
            ) : undefined
          }
        >
          {hasFeasibleRun && activeRun.data.allocations.length > 0 ? (
            stageMode === 'flow' ? (
              <NetworkFlowMap
                dataset={dataset}
                allocations={activeRun.data.allocations}
                algorithmLabel={activeRun.algorithm}
                compareAllocations={activeRun.algorithm === 'MILP' && baseOk ? baseBranch!.allocations : undefined}
                compareLabel="Baseline"
                defaultMode={reassignedCount > 0 ? 'diff' : 'routes'}
                onSelectOrder={onInspectOrder}
                onSelectWarehouse={onOpenWarehouse}
                maxOrdersDisplay={20}
              />
            ) : (
              <CostTopologyMap
                dataset={dataset}
                allocations={activeRun.data.allocations}
                compareAllocations={activeRun.algorithm === 'MILP' && baseOk ? baseBranch!.allocations : undefined}
                algorithmLabel={activeRun.algorithm}
                compareLabel="Baseline"
                onSelectOrder={onInspectOrder}
                onSelectWarehouse={onOpenWarehouse}
              />
            )
          ) : (
            <EmptyState
              icon={activeRun ? AlertTriangle : GitBranch}
              title={activeRun ? 'Không có phương án phân bổ hợp lệ' : 'Chưa có kết quả phân bổ'}
              description={executiveTakeaway}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('optimization')}
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Xem chẩn đoán chi tiết
                </button>
              }
            />
          )}
        </ChartContainer>

        {/* Right Companion Panel: Instant Cost Comparison + Live Warehouse Tank Strip */}
        <section className="surface-card flex flex-col justify-between gap-5 rounded-2xl p-5 lg:col-span-4">
          <div className="space-y-5">
            {/* Block 1: Thick Comparative Cost Bars */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold text-slate-900">So sánh chi phí trực tiếp</h3>
                {costComp.winner === 'MILP' && costComp.pctDiff !== null && (
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-emerald-700">
                    <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                    −{formatPercent(costComp.pctDiff, 1)}
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-slate-600">Baseline (Greedy)</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {baseOk ? formatCost(baseBranch!.summary.shipping_cost) : baseBranch ? baseBranch.status : '—'}
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${baseOk ? 'bg-slate-500' : 'bg-red-200'}`}
                      style={{
                        width: baseOk && baseBranch!.summary.shipping_cost
                          ? `${(baseBranch!.summary.shipping_cost / maxCompareCost) * 100}%`
                          : '0%',
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-medium text-slate-900">MILP (HiGHS)</span>
                    <span className="font-mono font-bold text-blue-700">
                      {milpOk ? formatCost(milpBranch!.summary.shipping_cost) : milpBranch ? milpBranch.status : '—'}
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${milpOk ? 'bg-blue-600' : 'bg-red-300'}`}
                      style={{
                        width: milpOk && milpBranch!.summary.shipping_cost
                          ? `${(milpBranch!.summary.shipping_cost / maxCompareCost) * 100}%`
                          : '0%',
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <hr className="border-slate-100" />

            {/* Block 2: Compact Live Warehouse Capacity Meters */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold text-slate-900">Tải từng kho</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('warehouses')}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  Chi tiết
                </button>
              </div>
              <div className="space-y-2">
                {sortedWarehouses.map((w) => {
                  const used = utilMap.get(w.warehouse_id) ?? 0;
                  const pct = w.capacity_orders > 0 ? Math.min(100, (used / w.capacity_orders) * 100) : 0;
                  const tone = getUtilizationTone(hasFeasibleRun ? pct : 0, w.capacity_orders);
                  const barCls =
                    tone === 'danger'
                      ? 'bg-red-500'
                      : tone === 'warning'
                      ? 'bg-amber-500'
                      : tone === 'normal'
                      ? 'bg-emerald-500'
                      : 'bg-slate-300';
                  return (
                    <button
                      key={w.warehouse_id}
                      type="button"
                      onClick={() => onOpenWarehouse(w.warehouse_id)}
                      className="group w-full rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-50"
                    >
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="truncate font-mono font-semibold text-slate-800 group-hover:text-blue-700">
                          {w.warehouse_id}{' '}
                          <span className="font-sans font-normal text-slate-400">· {w.name}</span>
                        </span>
                        <span className="ml-2 shrink-0 font-mono text-slate-700">
                          {hasFeasibleRun ? used : 0}/{w.capacity_orders}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full transition-all duration-300 ${barCls}`} style={{ width: `${pct}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Quiet Footer Record Meta */}
          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              {hasFeasibleRun ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              )}
              {activeRun?.data.created_at ? formatTimestamp(activeRun.data.created_at) : 'SQLite local'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="font-medium text-blue-600 hover:underline"
            >
              Lịch sử
            </button>
          </div>
        </section>
      </div>

      {/* Focused Analytical Pair (Why we won + Where stock is tight) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <ChartContainer
          title={reassignedCount > 0 ? `Chi tiết ${reassignedCount} đơn đổi kho để giảm chi phí` : 'Cầu tiết kiệm chi phí'}
          subtitle={
            reassignedCount > 0
              ? 'Cột xanh là đơn giảm tiền; cột vàng là đơn nhường kho rẻ để lợi toàn cục'
              : 'So sánh khoảng cách tổng chi phí giữa Baseline Greedy và HiGHS MILP'
          }
          className="lg:col-span-6"
        >
          {reassignedCount > 0 && milpOk && baseOk ? (
            <OrderDeltaChart
              baselineAllocations={baseBranch!.allocations}
              milpAllocations={milpBranch!.allocations}
              onSelectOrder={onInspectOrder}
            />
          ) : milpOk && baseOk && baseBranch!.summary.shipping_cost !== null && milpBranch!.summary.shipping_cost !== null ? (
            <CostBridgeChart
              baselineCost={baseBranch!.summary.shipping_cost}
              milpCost={milpBranch!.summary.shipping_cost}
            />
          ) : (
            <EmptyState
              icon={TrendingDown}
              title={milpOk && !baseOk ? 'MILP giải được khi Baseline thất bại' : 'Chưa đủ dữ liệu so sánh'}
              description="Chạy so sánh Baseline và MILP để hiển thị biểu đồ phân tích chênh lệch từng đơn."
            />
          )}
        </ChartContainer>

        <ChartContainer
          title="Áp lực cung — cầu theo SKU"
          subtitle="Màu đỏ cảnh báo thiếu hàng toàn hệ thống; màu vàng báo tồn kho sát ngưỡng"
          className="lg:col-span-6"
        >
          <SkuBalanceChart dataset={dataset} />
        </ChartContainer>
      </div>

      {/* Architectural Warehouse Gallery */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold text-slate-900">Trung tâm phân phối</h3>
          <button
            type="button"
            onClick={() => onNavigate('warehouses')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
          >
            Xem bản đồ nhiệt tồn kho <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {sortedWarehouses.map((w) => {
            const invValues = Object.values(w.inventory);
            const inStockSkuCount = invValues.filter((v) => v > 0).length;
            const totalUnits = invValues.reduce((sum, v) => sum + v, 0);
            return (
              <WarehouseUtilizationCard
                key={w.warehouse_id}
                warehouseId={w.warehouse_id}
                name={w.name}
                used={utilMap.get(w.warehouse_id) ?? 0}
                capacity={w.capacity_orders}
                skuCount={dataset.skus.length}
                inStockSkuCount={inStockSkuCount}
                totalUnits={totalUnits}
                hasRun={hasFeasibleRun}
                imageUrl={getWarehouseImage(w.warehouse_id)}
                onClick={() => onOpenWarehouse(w.warehouse_id)}
              />
            );
          })}
        </div>
        {sortedWarehouses.length === 0 && (
          <EmptyState
            icon={Warehouse}
            title="Không có kho nào"
            description="Bộ dữ liệu hiện tại không chứa bản ghi kho."
          />
        )}
      </section>
    </div>
  );
}
