import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  DollarSign,
  GitBranch,
  GitCompare,
  Play,
  Search,
  Timer,
  Truck,
  Warehouse,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CompareResponse, DatasetDetail, RunPayload } from '../types';
import {
  computeCostComparison,
  formatCost,
  formatDuration,
  formatPercent,
  getDatasetKindLabel,
  getDatasetOriginLabel,
  getTerminationLabel,
} from '../utils/format';
import { ChartContainer, EmptyState, ErrorState, KpiCard, StatusBadge } from '../components/ui';
import { InfeasibilityPanel } from '../components/InfeasibilityPanel';
import { NetworkFlowMap } from '../components/NetworkFlowMap';
import { CostMatrixHeatmap } from '../components/CostMatrixHeatmap';
import { PolicyVerificationCard } from '../components/PolicyVerificationCard';
import { WhatIfSimulator } from '../components/WhatIfSimulator';
import { OrderDeltaChart } from '../components/VisualAnalytics';
import { CostTopologyMap } from '../components/CostTopologyMap';
import { AllocationReplay } from '../components/AllocationReplay';

type OptTab = 'overview' | 'topology' | 'replay' | 'heatmap' | 'verify' | 'whatif';

export function OptimizationPage({
  dataset,
  algorithmChoice,
  setAlgorithmChoice,
  timeLimit,
  setTimeLimit,
  running,
  runError,
  compareResult,
  latestMilp,
  latestBaseline,
  onRun,
  onInspectOrder,
  onOpenWarehouse,
}: {
  dataset: DatasetDetail;
  algorithmChoice: 'COMPARE' | 'MILP' | 'BASELINE';
  setAlgorithmChoice: (algo: 'COMPARE' | 'MILP' | 'BASELINE') => void;
  timeLimit: number;
  setTimeLimit: (sec: number) => void;
  running: boolean;
  runError: string;
  compareResult: CompareResponse | null;
  latestMilp: RunPayload | null;
  latestBaseline: RunPayload | null;
  onRun: () => void;
  onInspectOrder: (orderId: string) => void;
  onOpenWarehouse: (warehouseId: string) => void;
}) {
  const [flowSource, setFlowSource] = useState<'MILP' | 'BASELINE'>('MILP');
  const [allocQuery, setAllocQuery] = useState('');
  const [activeTab, setActiveTab] = useState<OptTab>('overview');

  // Prefer fresh compareResult, fall back to latest SQLite-persisted run for this dataset
  const milp = compareResult?.milp ?? (latestMilp
    ? {
        run_id: latestMilp.run_id,
        status: latestMilp.status,
        termination_reason: latestMilp.termination_reason,
        shipping_cost: latestMilp.summary.shipping_cost,
        assigned_orders: latestMilp.summary.assigned_orders,
        unassigned_orders: latestMilp.summary.unassigned_orders,
        solve_time_seconds: latestMilp.summary.solve_time_seconds,
        summary: latestMilp.summary,
        allocations: latestMilp.allocations,
        warehouse_utilization: latestMilp.warehouse_utilization,
        diagnostics: latestMilp.diagnostics,
        created_at: latestMilp.created_at,
      }
    : null);

  const base = compareResult?.baseline ?? (latestBaseline
    ? {
        run_id: latestBaseline.run_id,
        status: latestBaseline.status,
        termination_reason: latestBaseline.termination_reason,
        shipping_cost: latestBaseline.summary.shipping_cost,
        assigned_orders: latestBaseline.summary.assigned_orders,
        unassigned_orders: latestBaseline.summary.unassigned_orders,
        solve_time_seconds: latestBaseline.summary.solve_time_seconds,
        summary: latestBaseline.summary,
        allocations: latestBaseline.allocations,
        warehouse_utilization: latestBaseline.warehouse_utilization,
        diagnostics: latestBaseline.diagnostics,
        created_at: latestBaseline.created_at,
      }
    : null);

  const hasAnyResult = !!milp || !!base;

  const activeSource = useMemo<'MILP' | 'BASELINE' | null>(() => {
    if (flowSource === 'MILP' && milp && (milp.status === 'OPTIMAL' || milp.status === 'FEASIBLE')) return 'MILP';
    if (flowSource === 'BASELINE' && base && (base.status === 'OPTIMAL' || base.status === 'FEASIBLE')) return 'BASELINE';
    if (milp && (milp.status === 'OPTIMAL' || milp.status === 'FEASIBLE')) return 'MILP';
    if (base && (base.status === 'OPTIMAL' || base.status === 'FEASIBLE')) return 'BASELINE';
    if (milp) return 'MILP';
    if (base) return 'BASELINE';
    return null;
  }, [flowSource, milp, base]);

  const activeRunData = activeSource === 'MILP' ? milp : activeSource === 'BASELINE' ? base : null;
  const totalOrders = dataset.orders.length;
  const totalCapacity = dataset.warehouses.reduce((sum, w) => sum + w.capacity_orders, 0);

  const milpOk = !!milp && (milp.status === 'OPTIMAL' || milp.status === 'FEASIBLE');
  const baseOk = !!base && (base.status === 'OPTIMAL' || base.status === 'FEASIBLE');

  const costComp = computeCostComparison(
    baseOk ? base!.shipping_cost : null,
    milpOk ? milp!.shipping_cost : null
  );

  const costChartData = useMemo(() => {
    const rows: Array<{ name: string; cost: number; fill: string }> = [];
    if (baseOk && base!.shipping_cost !== null) {
      rows.push({
        name: 'Baseline (Greedy)',
        cost: base!.shipping_cost,
        fill: '#64748B',
      });
    }
    if (milpOk && milp!.shipping_cost !== null) {
      rows.push({
        name: 'MILP (HiGHS)',
        cost: milp!.shipping_cost,
        fill: costComp.winner === 'MILP' ? '#16A34A' : costComp.winner === 'BASELINE' ? '#DC2626' : '#2563EB',
      });
    }
    return rows;
  }, [baseOk, base, milpOk, milp, costComp.winner]);

  // Exact orders reassigned by MILP vs Baseline
  const reassignmentDiffs = useMemo(() => {
    if (!baseOk || !milpOk) return [];
    const baseMap = new Map(base!.allocations.map((a) => [a.order_id, a]));
    const milpMap = new Map(milp!.allocations.map((a) => [a.order_id, a]));
    const diffs: Array<{
      order_id: string;
      baseWh: string;
      baseCost: number;
      milpWh: string;
      milpCost: number;
      delta: number;
    }> = [];
    milpMap.forEach((m, orderId) => {
      const b = baseMap.get(orderId);
      if (b && b.warehouse_id !== m.warehouse_id) {
        diffs.push({
          order_id: orderId,
          baseWh: b.warehouse_id,
          baseCost: b.shipping_cost,
          milpWh: m.warehouse_id,
          milpCost: m.shipping_cost,
          delta: Math.round((b.shipping_cost - m.shipping_cost) * 1e6) / 1e6,
        });
      }
    });
    return diffs.sort((a, b) => b.delta - a.delta);
  }, [baseOk, milpOk, base, milp]);

  const filteredAllocations = useMemo(() => {
    if (!activeRunData) return [];
    const q = allocQuery.trim().toLowerCase();
    return activeRunData.allocations.filter(
      (a) =>
        !q ||
        a.order_id.toLowerCase().includes(q) ||
        a.warehouse_id.toLowerCase().includes(q)
    );
  }, [activeRunData, allocQuery]);

  const usedWarehousesCount = activeRunData
    ? new Set(activeRunData.allocations.map((a) => a.warehouse_id)).size
    : 0;

  return (
    <div className="space-y-6">
      {/* Control Workspace Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-blue-700">{dataset.dataset_id}</span>
              <span aria-hidden="true">·</span>
              <span>{getDatasetKindLabel(dataset.dataset_kind)}</span>
              <span aria-hidden="true">·</span>
              <span>{getDatasetOriginLabel(dataset)}</span>
              {dataset.metadata?.seed !== undefined && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">Seed {dataset.metadata.seed}</span>
                </>
              )}
            </div>
            <h2 className="text-lg font-semibold text-slate-900">{dataset.name}</h2>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-600">{dataset.description}</p>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-slate-600 tabular-nums">
              <span>
                Đơn hàng: <strong className="font-mono text-slate-900">{totalOrders}</strong>
              </span>
              <span>
                Kho vận hành: <strong className="font-mono text-slate-900">{dataset.warehouses.length}</strong>
              </span>
              <span>
                SKU: <strong className="font-mono text-slate-900">{dataset.skus.length}</strong>
              </span>
              <span>
                Tổng công suất: <strong className="font-mono text-slate-900">{totalCapacity}</strong> đơn
              </span>
              <span>
                Chính sách: <strong className="font-mono text-slate-900">Policy A (không tách đơn)</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3 shrink-0">
            <div>
              <label htmlFor="algo-select" className="mb-1 block text-[11px] font-medium text-slate-500">
                Thuật toán
              </label>
              <select
                id="algo-select"
                value={algorithmChoice}
                onChange={(e) => setAlgorithmChoice(e.target.value as 'COMPARE' | 'MILP' | 'BASELINE')}
                className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
              >
                <option value="COMPARE">So sánh Baseline + MILP</option>
                <option value="MILP">Chỉ MILP (HiGHS)</option>
                <option value="BASELINE">Chỉ Baseline (Greedy)</option>
              </select>
            </div>

            <div>
              <label htmlFor="time-limit" className="mb-1 block text-[11px] font-medium text-slate-500">
                Giới hạn (giây)
              </label>
              <select
                id="time-limit"
                value={timeLimit}
                onChange={(e) => setTimeLimit(Number(e.target.value))}
                className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
              >
                <option value={10}>10s</option>
                <option value={30}>30s</option>
                <option value={60}>60s</option>
              </select>
            </div>

            <button
              type="button"
              disabled={running}
              onClick={onRun}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              {running ? 'Đang tối ưu...' : 'Chạy tối ưu'}
            </button>
          </div>
        </div>
      </section>

      {runError && <ErrorState title="Không thể chạy tối ưu" message={runError} onRetry={onRun} />}

      {/* Enterprise Workbench Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Chế độ phân tích tối ưu">
        {[
          { id: 'overview', label: 'Tổng quan & Mạng lưới' },
          { id: 'topology', label: 'Không gian chi phí' },
          { id: 'replay', label: 'Xem thuật toán giải' },
          { id: 'heatmap', label: 'Ma trận chi phí' },
          { id: 'verify', label: 'Kiểm định Policy A' },
          { id: 'whatif', label: 'Mô phỏng What-If' },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id as OptTab)}
              className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'whatif' ? (
        <WhatIfSimulator key={dataset.dataset_id} dataset={dataset} onInspectOrder={onInspectOrder} />
      ) : activeTab === 'topology' ? (
        <ChartContainer
          title="Không gian lực chi phí vận chuyển (Cost-Affinity Topology)"
          subtitle="Bố trí kho theo vòng tròn chuẩn và định vị đơn hàng dựa trên trọng số chi phí thực tế — càng xa kho được gán, lực căng Regret càng lớn"
        >
          <CostTopologyMap
            dataset={dataset}
            allocations={activeRunData?.allocations ?? []}
            compareAllocations={
              activeSource === 'MILP' && baseOk
                ? base!.allocations
                : activeSource === 'BASELINE' && milpOk
                ? milp!.allocations
                : undefined
            }
            algorithmLabel={activeSource ?? 'MILP'}
            compareLabel={activeSource === 'MILP' ? 'Baseline' : 'MILP'}
            onSelectOrder={onInspectOrder}
            onSelectWarehouse={onOpenWarehouse}
          />
        </ChartContainer>
      ) : activeTab === 'replay' ? (
        hasAnyResult ? (
          <AllocationReplay
            dataset={dataset}
            baseline={base}
            milp={milp}
            onInspectOrder={onInspectOrder}
          />
        ) : (
          <EmptyState
            icon={GitBranch}
            title="Chưa có dữ liệu chạy để phát lại"
            description="Nhấn 'Chạy tối ưu' phía trên để lưu kết quả Baseline và MILP, sau đó xem lại quá trình phân bổ từng đơn hàng."
          />
        )
      ) : activeTab === 'heatmap' ? (
        <ChartContainer
          title="Ma trận chi phí vận chuyển (Order × Warehouse Heatmap)"
          subtitle="Phân tích chi phí từng tuyến, tuyến đủ điều kiện và mức Regret so với tuyến rẻ nhất của mỗi đơn"
          action={
            baseOk && milpOk ? (
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setFlowSource('MILP')}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    activeSource === 'MILP' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  MILP
                </button>
                <button
                  type="button"
                  onClick={() => setFlowSource('BASELINE')}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    activeSource === 'BASELINE' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Baseline
                </button>
              </div>
            ) : undefined
          }
        >
          <CostMatrixHeatmap
            dataset={dataset}
            allocations={activeRunData?.allocations ?? []}
            compareAllocations={
              activeSource === 'MILP' && baseOk
                ? base!.allocations
                : activeSource === 'BASELINE' && milpOk
                ? milp!.allocations
                : undefined
            }
            algorithmLabel={activeSource ?? 'MILP'}
            onSelectOrder={onInspectOrder}
          />
        </ChartContainer>
      ) : activeTab === 'verify' ? (
        activeRunData && activeRunData.allocations.length > 0 ? (
          <ChartContainer
            title="Kiểm định toán học độc lập — Policy A"
            subtitle={`Đối chiếu nghiệm thực tế (${activeSource}) với toàn bộ ràng buộc gán đơn, tuyến, năng lực và tồn kho`}
            action={
              baseOk && milpOk ? (
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setFlowSource('MILP')}
                    className={`rounded-md px-3 py-1 text-xs font-medium ${
                      activeSource === 'MILP' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    MILP
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlowSource('BASELINE')}
                    className={`rounded-md px-3 py-1 text-xs font-medium ${
                      activeSource === 'BASELINE' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Baseline
                  </button>
                </div>
              ) : undefined
            }
          >
            <PolicyVerificationCard
              dataset={dataset}
              allocations={activeRunData.allocations}
              reportedCost={activeRunData.shipping_cost}
              remainingStock={activeRunData.diagnostics.remaining_stock}
              algorithmLabel={activeSource ?? 'MILP'}
            />
          </ChartContainer>
        ) : (
          <EmptyState
            icon={GitBranch}
            title="Chưa có nghiệm khả thi để kiểm định"
            description="Bộ dữ liệu này hiện chưa có phương án phân bổ đầy đủ theo Policy A."
          />
        )
      ) : !hasAnyResult && !running ? (
        <EmptyState
          icon={GitBranch}
          title="Sẵn sàng chạy tối ưu phân bổ"
          description="Chọn thuật toán ở phía trên và nhấn 'Chạy tối ưu' để thực thi trực tiếp trên dữ liệu hiện tại, lưu kết quả vào SQLite và hiển thị chẩn đoán đầy đủ."
        />
      ) : null}

      {activeTab === 'overview' && hasAnyResult && activeRunData && (
        <>
          {/* 6 KPI cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <KpiCard
              label="Tổng chi phí"
              value={activeRunData.shipping_cost !== null ? formatCost(activeRunData.shipping_cost) : 'N/A'}
              sub={activeSource ?? undefined}
              icon={DollarSign}
              tone={activeRunData.shipping_cost !== null ? 'blue' : 'neutral'}
            />
            <KpiCard
              label="Đơn đã phân bổ"
              value={`${activeRunData.assigned_orders}/${totalOrders}`}
              sub={formatPercent((activeRunData.assigned_orders / Math.max(1, totalOrders)) * 100, 0)}
              icon={CheckCircle2}
              tone={activeRunData.assigned_orders === totalOrders ? 'green' : 'amber'}
            />
            <KpiCard
              label="Đơn chưa phân bổ"
              value={activeRunData.unassigned_orders}
              sub={activeRunData.unassigned_orders === 0 ? 'Đáp ứng 100%' : 'Cần kiểm tra ràng buộc'}
              icon={Truck}
              tone={activeRunData.unassigned_orders === 0 ? 'green' : 'red'}
            />
            <KpiCard
              label="Số kho sử dụng"
              value={`${usedWarehousesCount}/${dataset.warehouses.length}`}
              sub={`Tổng NL ${totalCapacity} đơn`}
              icon={Warehouse}
              tone="neutral"
            />
            <KpiCard
              label="Thời gian giải"
              value={formatDuration(activeRunData.solve_time_seconds)}
              sub={activeSource === 'MILP' ? 'HiGHS (SciPy)' : 'Greedy'}
              icon={Timer}
              tone="neutral"
            />
            <KpiCard
              label="Trạng thái solver"
              value={
                activeRunData.status === 'OPTIMAL'
                  ? 'Optimal'
                  : activeRunData.status === 'FEASIBLE'
                  ? 'Feasible'
                  : activeRunData.status === 'INFEASIBLE'
                  ? 'Infeasible'
                  : activeRunData.status === 'NO_SOLUTION_FOUND'
                  ? 'No Solution'
                  : 'Error'
              }
              sub={getTerminationLabel(activeRunData.termination_reason)}
              icon={Clock}
              tone={
                activeRunData.status === 'OPTIMAL' || activeRunData.status === 'FEASIBLE'
                  ? 'green'
                  : activeRunData.status === 'NO_SOLUTION_FOUND'
                  ? 'amber'
                  : 'red'
              }
            />
          </div>

          {/* Failure / Infeasibility Diagnostics */}
          {milp && (milp.status === 'INFEASIBLE' || milp.status === 'NO_SOLUTION_FOUND' || milp.status === 'ERROR') && (
            <InfeasibilityPanel
              status={milp.status}
              terminationReason={milp.termination_reason}
              algorithm="MILP"
              diagnostics={milp.diagnostics}
              report={milp.diagnostics.constraint_report ?? dataset.constraint_preview}
              onInspectOrder={onInspectOrder}
            />
          )}

          {base && (base.status === 'INFEASIBLE' || base.status === 'NO_SOLUTION_FOUND' || base.status === 'ERROR') && (
            <InfeasibilityPanel
              status={base.status}
              terminationReason={base.termination_reason}
              algorithm="BASELINE"
              diagnostics={base.diagnostics}
              report={base.diagnostics.constraint_report ?? dataset.constraint_preview}
              onInspectOrder={onInspectOrder}
            />
          )}

          {/* Interactive Hub-and-Spoke Allocation Network Map */}
          {activeRunData.allocations.length > 0 && (
            <ChartContainer
              title="Bản đồ mạng phân bổ Kho → Đơn hàng"
              subtitle={`So sánh trực quan cách ${activeSource} kết nối đơn hàng với kho phân phối`}
              action={
                baseOk && milpOk ? (
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setFlowSource('MILP')}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                        activeSource === 'MILP' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      MILP (HiGHS)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlowSource('BASELINE')}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                        activeSource === 'BASELINE' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Baseline (Greedy)
                    </button>
                  </div>
                ) : undefined
              }
            >
              <NetworkFlowMap
                dataset={dataset}
                allocations={activeRunData.allocations}
                algorithmLabel={activeSource!}
                compareAllocations={
                  activeSource === 'MILP' && baseOk
                    ? base!.allocations
                    : activeSource === 'BASELINE' && milpOk
                    ? milp!.allocations
                    : undefined
                }
                compareLabel={activeSource === 'MILP' ? 'Baseline' : 'MILP'}
                onSelectOrder={onInspectOrder}
                onSelectWarehouse={onOpenWarehouse}
                maxOrdersDisplay={24}
              />
            </ChartContainer>
          )}

          {/* Grouped cost bar chart + comparison matrix */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <ChartContainer
              title="Biểu đồ so sánh chi phí vận chuyển"
              subtitle="Giá trị thấp hơn là phương án tốt hơn"
              className="lg:col-span-5"
            >
              {costChartData.length > 0 ? (
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={costChartData} margin={{ top: 12, right: 16, left: -8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                      <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                      <Tooltip
                        formatter={(val) => [formatCost(Number(val)), 'Tổng chi phí']}
                        contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                      />
                      <Bar dataKey="cost" radius={[6, 6, 0, 0]} maxBarSize={76}>
                        {costChartData.map((entry) => (
                          <Cell key={entry.name} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  icon={DollarSign}
                  title="Không có chi phí hợp lệ"
                  description="Chưa có thuật toán nào tìm được lời giải khả thi cho bộ dữ liệu này."
                />
              )}
            </ChartContainer>

            <ChartContainer
              title="Bảng đối chiếu chi tiết Baseline vs MILP"
              subtitle={costComp.summaryText}
              className="lg:col-span-7"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-4 font-medium">Chỉ số</th>
                      <th className="py-2.5 px-3 font-medium">Baseline (Greedy)</th>
                      <th className="py-2.5 pl-3 font-medium">MILP (HiGHS)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-600">Trạng thái solver</td>
                      <td className="py-2.5 px-3">
                        {base ? <StatusBadge status={base.status} /> : <span className="text-slate-400">Chưa chạy</span>}
                      </td>
                      <td className="py-2.5 pl-3">
                        {milp ? <StatusBadge status={milp.status} /> : <span className="text-slate-400">Chưa chạy</span>}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-600">Tổng chi phí</td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                        {formatCost(base?.shipping_cost)}
                      </td>
                      <td className="py-2.5 pl-3 font-mono font-semibold text-slate-900">
                        {formatCost(milp?.shipping_cost)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-600">Chênh lệch (Baseline − MILP)</td>
                      <td className="py-2.5 px-3 font-mono text-slate-400">—</td>
                      <td
                        className={`py-2.5 pl-3 font-mono font-semibold ${
                          costComp.winner === 'MILP'
                            ? 'text-emerald-700'
                            : costComp.winner === 'BASELINE'
                            ? 'text-red-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {costComp.absDiff !== null ? (
                          <>
                            {costComp.absDiff > 0 ? '+' : ''}
                            {formatCost(costComp.absDiff)}
                            {costComp.pctDiff !== null && (
                              <span className="ml-1.5 font-normal">
                                ({costComp.pctDiff > 0 ? `giảm ${formatPercent(costComp.pctDiff, 2)}` : costComp.pctDiff < 0 ? `tăng ${formatPercent(Math.abs(costComp.pctDiff), 2)}` : '0%'})
                              </span>
                            )}
                          </>
                        ) : (
                          'N/A'
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-600">Đơn đã phân bổ</td>
                      <td className="py-2.5 px-3 font-mono text-slate-900">
                        {base ? `${base.assigned_orders}/${totalOrders}` : '—'}
                      </td>
                      <td className="py-2.5 pl-3 font-mono text-slate-900">
                        {milp ? `${milp.assigned_orders}/${totalOrders}` : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-600">Số kho sử dụng</td>
                      <td className="py-2.5 px-3 font-mono text-slate-900">
                        {baseOk
                          ? `${new Set(base!.allocations.map((a) => a.warehouse_id)).size}/${dataset.warehouses.length}`
                          : '—'}
                      </td>
                      <td className="py-2.5 pl-3 font-mono text-slate-900">
                        {milpOk
                          ? `${new Set(milp!.allocations.map((a) => a.warehouse_id)).size}/${dataset.warehouses.length}`
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-600">Thời gian giải</td>
                      <td className="py-2.5 px-3 font-mono text-slate-900">
                        {base ? formatDuration(base.solve_time_seconds) : '—'}
                      </td>
                      <td className="py-2.5 pl-3 font-mono text-slate-900">
                        {milp ? formatDuration(milp.solve_time_seconds) : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 text-slate-600">Lý do kết thúc</td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {base ? getTerminationLabel(base.termination_reason) : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-slate-700">
                        {milp ? getTerminationLabel(milp.termination_reason) : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </ChartContainer>
          </div>

          {/* Order Reassignment Diff Chart + Table */}
          {reassignmentDiffs.length > 0 && baseOk && milpOk && (
            <ChartContainer
              title={`Thay đổi phân bổ: MILP so với Baseline (${reassignmentDiffs.length} đơn được điều hướng lại)`}
              subtitle="Cột xanh là đơn giảm chi phí; cột vàng là đơn chấp nhận tăng nhẹ để giải phóng năng lực cho lợi ích lớn hơn"
              action={<GitCompare className="h-4 w-4 text-blue-600" aria-hidden="true" />}
            >
              <div className="space-y-5">
                <OrderDeltaChart
                  baselineAllocations={base!.allocations}
                  milpAllocations={milp!.allocations}
                  onSelectOrder={onInspectOrder}
                />
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Mã đơn</th>
                      <th className="px-4 py-2.5 font-medium">Điều hướng kho</th>
                      <th className="px-4 py-2.5 text-right font-medium">Chi phí Baseline</th>
                      <th className="px-4 py-2.5 text-right font-medium">Chi phí MILP</th>
                      <th className="px-4 py-2.5 text-right font-medium">Chênh lệch (B − M)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reassignmentDiffs.map((d) => (
                      <tr
                        key={d.order_id}
                        className="cursor-pointer hover:bg-blue-50/40"
                        onClick={() => onInspectOrder(d.order_id)}
                      >
                        <td className="px-4 py-2.5 font-mono font-semibold text-blue-700">{d.order_id}</td>
                        <td className="px-4 py-2.5 font-mono">
                          <span className="text-slate-600">{d.baseWh}</span>
                          <ArrowRight className="mx-1.5 inline h-3 w-3 text-slate-400" aria-hidden="true" />
                          <span className="font-semibold text-slate-900">{d.milpWh}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                          {formatCost(d.baseCost)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-medium text-slate-900">
                          {formatCost(d.milpCost)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono font-semibold ${
                            d.delta > 0 ? 'text-emerald-700' : d.delta < 0 ? 'text-amber-700' : 'text-slate-500'
                          }`}
                        >
                          {d.delta > 0 ? `+${formatCost(d.delta)}` : formatCost(d.delta)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </div>
            </ChartContainer>
          )}

          {/* Detailed allocation table */}
          {activeRunData.allocations.length > 0 && (
            <ChartContainer
              title={`Bảng kết quả phân bổ chi tiết (${activeSource})`}
              subtitle={`Hiển thị ${filteredAllocations.length} / ${activeRunData.allocations.length} đơn hàng đã được gán`}
              action={
                <div className="relative w-52">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    type="search"
                    value={allocQuery}
                    onChange={(e) => setAllocQuery(e.target.value)}
                    aria-label="Lọc bảng kết quả phân bổ"
                    placeholder="Tìm mã đơn hoặc kho..."
                    className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </div>
              }
            >
              <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Mã đơn</th>
                      <th className="px-4 py-2.5 font-medium">Kho phân bổ</th>
                      <th className="px-4 py-2.5 text-right font-medium">Chi phí vận chuyển</th>
                      <th className="px-4 py-2.5 font-medium">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {filteredAllocations.map((a) => (
                      <tr
                        key={a.order_id}
                        className="cursor-pointer hover:bg-blue-50/40"
                        onClick={() => onInspectOrder(a.order_id)}
                      >
                        <td className="px-4 py-2.5 font-mono font-semibold text-blue-700">{a.order_id}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-800">{a.warehouse_id}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-medium text-slate-900">
                          {formatCost(a.shipping_cost)}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status="ASSIGNED" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ChartContainer>
          )}
        </>
      )}
    </div>
  );
}
