import React, { useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  History,
  Play,
  ShoppingCart,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { runAllBenchmarks } from '../api';
import type {
  BenchmarkSuiteResponse,
  CompareResponse,
  DatasetDetail,
  DatasetSummary,
  RunListItem,
  RunPayload,
} from '../types';
import {
  computeCostComparison,
  downloadCsv,
  formatCost,
  formatDuration,
  formatPercent,
  formatTimestamp,
  getDatasetKindLabel,
} from '../utils/format';
import { ChartContainer, EmptyState, ErrorState, StatusBadge } from '../components/ui';

export function ReportsPage({
  dataset,
  compareResult,
  latestMilp,
  latestBaseline,
  runs,
  onRefreshRuns,
  datasets,
  datasetsCount,
}: {
  dataset: DatasetDetail;
  compareResult: CompareResponse | null;
  latestMilp: RunPayload | null;
  latestBaseline: RunPayload | null;
  runs: RunListItem[];
  onRefreshRuns?: () => void;
  datasets: DatasetSummary[];
  datasetsCount: number;
}) {
  const currencyByDataset = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of datasets) {
      map.set(item.dataset_id, (item.currency || 'VND').toUpperCase());
    }
    return map;
  }, [datasets]);

  const currencyOf = (datasetId: string | null | undefined) =>
    (datasetId ? currencyByDataset.get(datasetId) : undefined) || 'VND';
  const datasetCurrency = (
    typeof dataset.metadata?.currency === 'string'
      ? dataset.metadata.currency
      : currencyOf(dataset.dataset_id)
  ).toUpperCase();

  const [benchLoading, setBenchLoading] = React.useState(false);
  const [benchError, setBenchError] = React.useState('');
  const [benchSuite, setBenchSuite] = React.useState<BenchmarkSuiteResponse | null>(null);

  async function handleRunAllBenchmarks() {
    setBenchLoading(true);
    setBenchError('');
    try {
      const res = await runAllBenchmarks();
      setBenchSuite(res);
      onRefreshRuns?.();
    } catch (err) {
      setBenchError(err instanceof Error ? err.message : 'Lỗi chạy benchmark suite');
    } finally {
      setBenchLoading(false);
    }
  }

  function handleExportBenchmarkCsv() {
    if (!benchSuite) return;
    const headers = [
      'dataset_id',
      'dataset_kind',
      'num_orders',
      'num_warehouses',
      'num_skus',
      'total_capacity',
      'baseline_status',
      'baseline_cost',
      'baseline_time_s',
      'milp_status',
      'milp_cost',
      'milp_time_s',
      'savings_abs',
      'savings_pct',
      'winner',
    ];
    const rows = benchSuite.rows.map((r) => [
      r.dataset_id,
      r.dataset_kind,
      r.num_orders,
      r.num_warehouses,
      r.num_skus,
      r.total_capacity,
      r.baseline_status,
      r.baseline_cost ?? '',
      r.baseline_time_seconds.toFixed(6),
      r.milp_status,
      r.milp_cost ?? '',
      r.milp_time_seconds.toFixed(6),
      r.savings_abs ?? '',
      r.savings_pct ?? '',
      r.winner,
    ]);
    downloadCsv(`logimind-benchmark-suite-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  }
  const milpBranch = compareResult?.milp ?? latestMilp;
  const baseBranch = compareResult?.baseline ?? latestBaseline;

  const milpOk = !!milpBranch && (milpBranch.status === 'OPTIMAL' || milpBranch.status === 'FEASIBLE');
  const baseOk = !!baseBranch && (baseBranch.status === 'OPTIMAL' || baseBranch.status === 'FEASIBLE');

  const activeRun = milpOk ? { algorithm: 'MILP' as const, data: milpBranch! } : baseOk ? { algorithm: 'BASELINE' as const, data: baseBranch! } : null;

  const costComp = computeCostComparison(
    baseOk ? baseBranch!.summary.shipping_cost : null,
    milpOk ? milpBranch!.summary.shipping_cost : null
  );

  const datasetRuns = useMemo(
    () => runs.filter((r) => r.dataset_id === dataset.dataset_id),
    [runs, dataset.dataset_id]
  );

  // 1. Cost comparison chart across algorithms for current dataset
  const costComparisonData = useMemo(() => {
    const items: Array<{ name: string; cost: number; color: string }> = [];
    if (baseOk && baseBranch!.summary.shipping_cost !== null) {
      items.push({ name: 'Baseline (Greedy)', cost: baseBranch!.summary.shipping_cost, color: '#64748B' });
    }
    if (milpOk && milpBranch!.summary.shipping_cost !== null) {
      items.push({ name: 'MILP (HiGHS)', cost: milpBranch!.summary.shipping_cost, color: '#2563EB' });
    }
    return items;
  }, [baseOk, baseBranch, milpOk, milpBranch]);

  // 2. Warehouse utilization chart data
  const warehouseUtilData = useMemo(() => {
    const usedMap = new Map<string, number>();
    if (activeRun) {
      activeRun.data.warehouse_utilization.forEach((u) => usedMap.set(u.warehouse_id, u.used_capacity_orders));
    }
    return [...dataset.warehouses]
      .sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id))
      .map((w) => {
        const used = usedMap.get(w.warehouse_id) ?? 0;
        const pct = w.capacity_orders > 0 ? Math.round((used / w.capacity_orders) * 1000) / 10 : 0;
        return {
          name: w.warehouse_id,
          used,
          remaining: Math.max(0, w.capacity_orders - used),
          pct,
        };
      });
  }, [dataset.warehouses, activeRun]);

  // 3. Order allocation success rate pie
  const successRateData = useMemo(() => {
    const total = dataset.orders.length;
    const assigned = activeRun ? activeRun.data.summary.assigned_orders : 0;
    const unassigned = Math.max(0, total - assigned);
    return {
      total,
      assigned,
      unassigned,
      rate: total > 0 ? (assigned / total) * 100 : 0,
      pie: [
        { name: 'Đã phân bổ', value: assigned, color: '#16A34A' },
        { name: 'Chưa phân bổ', value: unassigned, color: '#E2E8F0' },
      ],
    };
  }, [dataset.orders.length, activeRun]);

  // 4. Algorithm performance comparison aggregated from SQLite history
  const algoPerf = useMemo(() => {
    const calc = (algo: 'BASELINE' | 'MILP') => {
      const subset = runs.filter((r) => r.algorithm === algo);
      const feasible = subset.filter((r) => r.status === 'OPTIMAL' || r.status === 'FEASIBLE');
      const optimal = subset.filter((r) => r.status === 'OPTIMAL');
      const avgTime =
        subset.length > 0
          ? subset.reduce((s, r) => s + r.solve_time_seconds, 0) / subset.length
          : null;
      return {
        algo,
        totalRuns: subset.length,
        feasibleRuns: feasible.length,
        optimalRuns: optimal.length,
        successRate: subset.length > 0 ? (feasible.length / subset.length) * 100 : null,
        avgTime,
      };
    };
    return [calc('BASELINE'), calc('MILP')];
  }, [runs]);

  // 5. Historical chart for current dataset (or global runs)
  const historyChartData = useMemo(() => {
    return [...datasetRuns]
      .slice(0, 12)
      .reverse()
      .filter((r) => r.shipping_cost !== null)
      .map((r, i) => ({
        label: `#${i + 1} ${r.algorithm === 'MILP' ? 'MILP' : 'BASE'}`,
        cost: r.shipping_cost ?? 0,
        timeMs: Math.round(r.solve_time_seconds * 1000 * 100) / 100,
        algorithm: r.algorithm,
      }));
  }, [datasetRuns]);

  // 6. Tight / Infeasible order summary
  const orderBottlenecks = useMemo(() => {
    const diags = dataset.constraint_preview.order_diagnostics;
    return {
      zeroEligible: diags.filter((d) => d.eligible_count === 0),
      singleEligible: diags.filter((d) => d.eligible_count === 1),
      capacityShortage: dataset.constraint_preview.capacity_shortage,
      skuShortages: dataset.constraint_preview.sku_balance.filter((s) => s.shortage > 0),
    };
  }, [dataset.constraint_preview]);

  // 7. Cost contribution per warehouse
  const warehouseCostData = useMemo(() => {
    if (!activeRun || activeRun.data.allocations.length === 0) return [];
    const costMap = new Map<string, { cost: number; orders: number }>();
    activeRun.data.allocations.forEach((a) => {
      const prev = costMap.get(a.warehouse_id) ?? { cost: 0, orders: 0 };
      costMap.set(a.warehouse_id, {
        cost: Math.round((prev.cost + a.shipping_cost) * 100) / 100,
        orders: prev.orders + 1,
      });
    });
    return [...dataset.warehouses]
      .sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id))
      .map((w) => ({
        name: w.warehouse_id,
        cost: costMap.get(w.warehouse_id)?.cost ?? 0,
        orders: costMap.get(w.warehouse_id)?.orders ?? 0,
      }));
  }, [activeRun, dataset.warehouses]);

  const dateStamp = new Date().toISOString().slice(0, 10);

  function handleExportAllocationsCsv() {
    if (!activeRun || activeRun.data.allocations.length === 0) return;
    const headers = ['dataset_id', 'algorithm', 'order_id', 'warehouse_id', 'shipping_cost', 'status'];
    const rows = activeRun.data.allocations.map((a) => [
      dataset.dataset_id,
      activeRun.algorithm,
      a.order_id,
      a.warehouse_id,
      a.shipping_cost,
      activeRun.data.status,
    ]);
    downloadCsv(`logimind-allocations-${dataset.dataset_id}-${activeRun.algorithm.toLowerCase()}-${dateStamp}.csv`, headers, rows);
  }

  function handleExportWarehousesCsv() {
    const headers = [
      'dataset_id',
      'warehouse_id',
      'warehouse_name',
      'used_capacity_orders',
      'capacity_orders',
      'remaining_capacity_orders',
      'utilization_pct',
    ];
    const rows = dataset.warehouses.map((w) => {
      const util = activeRun?.data.warehouse_utilization.find((u) => u.warehouse_id === w.warehouse_id);
      const used = util?.used_capacity_orders ?? 0;
      const remaining = Math.max(0, w.capacity_orders - used);
      const pct = w.capacity_orders > 0 ? ((used / w.capacity_orders) * 100).toFixed(2) : '';
      return [dataset.dataset_id, w.warehouse_id, w.name, used, w.capacity_orders, remaining, pct];
    });
    downloadCsv(`logimind-warehouses-${dataset.dataset_id}-${dateStamp}.csv`, headers, rows);
  }

  function handleExportHistoryCsv() {
    if (runs.length === 0) return;
    const headers = [
      'run_id',
      'dataset_id',
      'algorithm',
      'status',
      'termination_reason',
      'shipping_cost',
      'assigned_orders',
      'unassigned_orders',
      'total_orders',
      'warehouses_used',
      'solve_time_seconds',
      'created_at',
    ];
    const rows = runs.map((r) => [
      r.run_id,
      r.dataset_id ?? '',
      r.algorithm,
      r.status,
      r.termination_reason,
      r.shipping_cost ?? '',
      r.assigned_orders,
      r.unassigned_orders,
      r.total_orders,
      r.warehouses_used,
      r.solve_time_seconds.toFixed(6),
      r.created_at,
    ]);
    downloadCsv(`logimind-history-${dateStamp}.csv`, headers, rows);
  }

  return (
    <div className="space-y-6">
      {/* Export toolbar */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Xuất báo cáo dữ liệu (CSV · UTF-8)</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Xuất trực tiếp dữ liệu đang hiển thị cho bộ dữ liệu <span className="font-mono font-medium text-slate-700">{dataset.dataset_id}</span> và lịch sử SQLite.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!activeRun || activeRun.data.allocations.length === 0}
            onClick={handleExportAllocationsCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Phân bổ CSV
          </button>
          <button
            type="button"
            onClick={handleExportWarehousesCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Năng lực kho CSV
          </button>
          <button
            type="button"
            disabled={runs.length === 0}
            onClick={handleExportHistoryCsv}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Lịch sử chạy CSV
          </button>
        </div>
      </section>

      {/* Row 1: Shipping Cost Comparison + Allocation Success Rate */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <ChartContainer
          title="1. So sánh chi phí vận chuyển"
          subtitle={costComp.summaryText}
          className="lg:col-span-7"
        >
          {costComparisonData.length > 0 ? (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={costComparisonData} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(v) => [formatCost(Number(v), datasetCurrency), 'Chi phí']}
                    contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                  />
                  <Bar dataKey="cost" radius={[6, 6, 0, 0]} maxBarSize={76}>
                    {costComparisonData.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              icon={BarChart3}
              title="Chưa có dữ liệu chi phí khả thi"
              description="Chạy tối ưu cho bộ dữ liệu hiện tại để tạo biểu đồ so sánh chi phí giữa Baseline và MILP."
            />
          )}
        </ChartContainer>

        <ChartContainer
          title="2. Tỷ lệ đáp ứng đơn hàng"
          subtitle={activeRun ? `Kết quả ${activeRun.algorithm} gần nhất` : 'Chưa có lần chạy khả thi'}
          className="lg:col-span-5"
        >
          {activeRun ? (
            <div className="flex flex-col items-center gap-4">
              <div className="h-[190px] w-[190px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={successRateData.pie}
                      dataKey="value"
                      innerRadius={58}
                      outerRadius={80}
                      stroke="none"
                      paddingAngle={2}
                    >
                      {successRateData.pie.map((e) => (
                        <Cell key={e.name} fill={e.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v) => [`${v} đơn`, 'Số lượng']}
                      contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="text-center text-xs text-slate-600 tabular-nums">
                <span className="font-mono text-2xl font-semibold text-slate-900">
                  {formatPercent(successRateData.rate, 1)}
                </span>
                <p className="mt-1">
                  {successRateData.assigned} / {successRateData.total} đơn được phân bổ thành công
                </p>
              </div>
            </div>
          ) : (
            <EmptyState
              icon={ShoppingCart}
              title="Chưa có tỷ lệ phân bổ"
              description="Chưa có phương án khả thi nào được lưu cho dataset này."
            />
          )}
        </ChartContainer>
      </div>

      {/* Row 2: Warehouse utilization + Infeasible/bottleneck summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <ChartContainer
          title="3. Mức sử dụng năng lực từng kho"
          subtitle={activeRun ? `Số đơn đã gán / còn trống (${activeRun.algorithm})` : 'Năng lực tối đa theo dữ liệu gốc'}
          className="lg:col-span-7"
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={warehouseUtilData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip
                  formatter={(v, name) => [`${v} đơn`, name === 'used' ? 'Đã dùng' : 'Còn trống']}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Legend formatter={(v) => (v === 'used' ? 'Đã dùng' : 'Còn trống')} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="used" stackId="u" fill="#2563EB" />
                <Bar dataKey="remaining" stackId="u" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartContainer>

        <ChartContainer
          title="4. Tổng hợp nút thắt & nguy cơ vô nghiệm"
          subtitle="Phân tích trực tiếp từ dữ liệu ràng buộc Policy A"
          className="lg:col-span-5"
        >
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5">
              <span className="text-slate-600">Thiếu hụt tổng năng lực kho</span>
              <span className={`font-mono font-semibold tabular-nums ${orderBottlenecks.capacityShortage > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                {orderBottlenecks.capacityShortage > 0 ? `Thiếu ${orderBottlenecks.capacityShortage} slot` : 'Không thiếu'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5">
              <span className="text-slate-600">SKU thiếu tồn kho toàn hệ thống</span>
              <span className={`font-mono font-semibold tabular-nums ${orderBottlenecks.skuShortages.length > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                {orderBottlenecks.skuShortages.length} SKU
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5">
              <span className="text-slate-600">Đơn không có kho đủ điều kiện</span>
              <span className={`font-mono font-semibold tabular-nums ${orderBottlenecks.zeroEligible.length > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                {orderBottlenecks.zeroEligible.length} đơn
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5">
              <span className="text-slate-600">Đơn chỉ có đúng 1 kho đủ điều kiện</span>
              <span className={`font-mono font-semibold tabular-nums ${orderBottlenecks.singleEligible.length > 0 ? 'text-amber-700' : 'text-slate-800'}`}>
                {orderBottlenecks.singleEligible.length} đơn
              </span>
            </div>

            {orderBottlenecks.zeroEligible.length === 0 &&
            orderBottlenecks.capacityShortage === 0 &&
            orderBottlenecks.skuShortages.length === 0 ? (
              <p className="flex items-center gap-1.5 pt-1 text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Không phát hiện vi phạm điều kiện cần toàn cục trong dữ liệu gốc.
              </p>
            ) : (
              <p className="flex items-center gap-1.5 pt-1 text-red-700">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                Bộ dữ liệu có điều kiện gây vô nghiệm — xem chi tiết tại trang Tối ưu phân bổ.
              </p>
            )}
          </div>
        </ChartContainer>
      </div>

      {/* Row 3: Algorithm performance aggregated from SQLite + Historical trend */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <ChartContainer
          title="5. Hiệu suất thuật toán (tổng hợp SQLite)"
          subtitle={`Tổng hợp trên ${runs.length} lần chạy đã lưu`}
          className="lg:col-span-5"
        >
          {runs.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Thuật toán</th>
                    <th className="py-2 px-2 text-right font-medium">Số lần</th>
                    <th className="py-2 px-2 text-right font-medium">Khả thi</th>
                    <th className="py-2 px-2 text-right font-medium">Tối ưu</th>
                    <th className="py-2 pl-2 text-right font-medium">TG TB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {algoPerf.map((p) => (
                    <tr key={p.algo}>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">{p.algo}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-700">{p.totalRuns}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-800">
                        {p.successRate !== null ? formatPercent(p.successRate, 0) : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-700">{p.optimalRuns}</td>
                      <td className="py-2.5 pl-2 text-right font-mono text-slate-700">
                        {p.avgTime !== null ? formatDuration(p.avgTime) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={History}
              title="Chưa có dữ liệu lịch sử"
              description="Thực thi các lần chạy tối ưu để hệ thống tổng hợp tỷ lệ khả thi và thời gian giải trung bình."
            />
          )}
        </ChartContainer>

        <ChartContainer
          title="6. Biến động chi phí qua các lần chạy"
          subtitle={
            historyChartData.length > 0
              ? `Các lần chạy khả thi đã lưu cho ${dataset.dataset_id}`
              : 'Chưa đủ dữ liệu lịch sử cho bộ dữ liệu này'
          }
          className="lg:col-span-7"
        >
          {historyChartData.length > 0 ? (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={historyChartData} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(v, name) => [
                      name === 'cost' ? formatCost(Number(v), datasetCurrency) : `${v} ms`,
                      name === 'cost' ? 'Chi phí' : 'Thời gian giải',
                    ]}
                    contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                  />
                  <Bar dataKey="cost" radius={[4, 4, 0, 0]} maxBarSize={44}>
                    {historyChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.algorithm === 'MILP' ? '#2563EB' : '#64748B'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              icon={BarChart3}
              title="Chưa có lịch sử khả thi"
              description="Chạy tối ưu ít nhất một lần trên bộ dữ liệu hiện tại để xem chuỗi lịch sử chi phí."
            />
          )}
          {runs.length > 0 && (
            <p className="mt-2 text-right text-[11px] text-slate-400">
              Cập nhật gần nhất: {formatTimestamp(runs[0]?.created_at)}
            </p>
          )}
        </ChartContainer>
      </div>

      {/* Row 4: Warehouse cost contribution */}
      <ChartContainer
        title="7. Đóng góp chi phí vận chuyển theo từng kho"
        subtitle={
          activeRun
            ? `Phân bổ tổng chi phí (${formatCost(activeRun.data.summary.shipping_cost, datasetCurrency)}) trên các kho theo ${activeRun.algorithm}`
            : 'Chưa có phương án khả thi để tính đóng góp chi phí'
        }
      >
        {warehouseCostData.length > 0 ? (
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={warehouseCostData} margin={{ top: 10, right: 20, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip
                  formatter={(v, name) => [
                    name === 'cost' ? formatCost(Number(v), datasetCurrency) : `${v} đơn`,
                    name === 'cost' ? 'Tổng chi phí kho' : 'Số đơn phụ trách',
                  ]}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Bar dataKey="cost" fill="#0D9488" radius={[5, 5, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState
            icon={BarChart3}
            title="Chưa có dữ liệu đóng góp chi phí"
            description="Chạy tối ưu để xem mức đóng góp chi phí vận chuyển của từng trung tâm phân phối."
          />
        )}
      </ChartContainer>

      {/* Row 5: Full 10-Dataset Benchmark Suite */}
      <ChartContainer
        title={`8. Benchmark Suite toàn bộ ${datasetsCount} bộ dữ liệu Policy A`}
        subtitle={`Thực thi trực tiếp Baseline Greedy và HiGHS MILP trên toàn bộ ${datasetsCount} datasets và lưu kết quả vào SQLite`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {benchSuite && (
              <button
                type="button"
                onClick={handleExportBenchmarkCsv}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                CSV Suite
              </button>
            )}
            <button
              type="button"
              disabled={benchLoading}
              onClick={handleRunAllBenchmarks}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              {benchLoading ? `Đang chạy ${datasetsCount * 2} lượt giải...` : `Chạy toàn bộ ${datasetsCount} datasets`}
            </button>
          </div>
        }
      >
        {benchError && <div className="mb-4"><ErrorState title="Lỗi chạy Benchmark Suite" message={benchError} onRetry={handleRunAllBenchmarks} /></div>}
        {benchSuite ? (
          <div className="space-y-5">
            {/* Visual Benchmark Charts */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 lg:col-span-7">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-800">So sánh chi phí: Baseline vs MILP (datasets khả thi)</h4>
                  <span className="text-[11px] text-slate-500">Thấp hơn là tốt hơn</span>
                </div>
                <div className="h-[230px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={benchSuite.rows
                        .filter((r) => r.milp_cost !== null)
                        .map((r) => ({
                          name: r.dataset_id.replace('sample-', '').replace('edge-', 'e:'),
                          baseline: r.baseline_cost,
                          milp: r.milp_cost,
                          currency: currencyOf(r.dataset_id),
                        }))}
                      margin={{ top: 10, right: 12, left: -8, bottom: 18 }}
                      barGap={2}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} angle={-20} textAnchor="end" interval={0} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748B' }} />
                      <Tooltip
                        contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                        formatter={(v, name, item) => [
                          v !== null && v !== undefined
                            ? formatCost(
                                Number(v),
                                (item?.payload as { currency?: string } | undefined)?.currency
                              )
                            : 'Thất bại',
                          name === 'milp' ? 'MILP (HiGHS)' : 'Baseline (Greedy)',
                        ]}
                      />
                      <Legend
                        wrapperStyle={{ fontSize: 11, paddingTop: 6 }}
                        formatter={(v) => (v === 'milp' ? 'MILP (HiGHS)' : 'Baseline (Greedy)')}
                      />
                      <Bar dataKey="baseline" fill="#64748B" radius={[3, 3, 0, 0]} maxBarSize={22} />
                      <Bar dataKey="milp" fill="#2563EB" radius={[3, 3, 0, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 lg:col-span-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-800">Thời gian giải MILP (mili-giây)</h4>
                  <span className="text-[11px] text-slate-500">Toàn bộ {datasetsCount} datasets</span>
                </div>
                <div className="h-[230px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[...benchSuite.rows]
                        .sort((a, b) => b.milp_time_seconds - a.milp_time_seconds)
                        .map((r) => ({
                          name: r.dataset_id.replace('sample-', '').replace('edge-', 'e:'),
                          ms: Math.round(r.milp_time_seconds * 1000 * 10) / 10,
                          status: r.milp_status,
                        }))}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 28, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                      <XAxis type="number" tick={{ fontSize: 10, fill: '#64748B' }} unit="ms" />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} width={76} />
                      <Tooltip
                        contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                        formatter={(v) => [`${v} ms`, 'Thời gian giải MILP']}
                      />
                      <Bar dataKey="ms" radius={[0, 4, 4, 0]} maxBarSize={16}>
                        {[...benchSuite.rows]
                          .sort((a, b) => b.milp_time_seconds - a.milp_time_seconds)
                          .map((r) => (
                            <Cell
                              key={r.dataset_id}
                              fill={r.milp_status === 'OPTIMAL' ? '#0D9488' : '#DC2626'}
                            />
                          ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-medium whitespace-nowrap">Dataset</th>
                  <th className="px-3 py-2.5 font-medium whitespace-nowrap">Loại</th>
                  <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap">Quy mô</th>
                  <th className="px-3 py-2.5 font-medium whitespace-nowrap">Baseline</th>
                  <th className="px-3 py-2.5 font-medium whitespace-nowrap">MILP (HiGHS)</th>
                  <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap">Tiết kiệm</th>
                  <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap">TG MILP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {benchSuite.rows.map((r) => (
                  <tr key={r.dataset_id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-slate-900">
                      {r.dataset_id}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                      {getDatasetKindLabel(r.dataset_kind)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-slate-700">
                      {r.num_orders}đ / {r.num_warehouses}k / {r.num_skus}s
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={r.baseline_status} compact />
                        <span className="font-mono text-slate-700">
                          {r.baseline_cost !== null ? formatCost(r.baseline_cost, currencyOf(r.dataset_id)) : '—'}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={r.milp_status} compact />
                        <span className="font-mono font-semibold text-slate-900">
                          {r.milp_cost !== null ? formatCost(r.milp_cost, currencyOf(r.dataset_id)) : '—'}
                        </span>
                      </div>
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold ${
                        r.winner === 'MILP'
                          ? 'text-emerald-700'
                          : r.winner === 'BASELINE'
                          ? 'text-red-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {r.savings_abs !== null
                        ? `${r.savings_abs > 0 ? '−' : r.savings_abs < 0 ? '+' : ''}${formatCost(Math.abs(r.savings_abs), currencyOf(r.dataset_id))}${
                            r.savings_pct !== null ? ` (${formatPercent(Math.abs(r.savings_pct), 1)})` : ''
                          }`
                        : r.winner === 'MILP'
                        ? 'Baseline tắc'
                        : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-slate-600">
                      {formatDuration(r.milp_time_seconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        ) : (
          <EmptyState
            icon={BarChart3}
            title={`Sẵn sàng chạy kiểm thử toàn bộ ${datasetsCount} datasets`}
            description={`Nhấn 'Chạy toàn bộ ${datasetsCount} datasets' để backend thực thi thật ${datasetsCount * 2} lượt giải (Baseline + HiGHS MILP) trên toàn bộ benchmark & edge cases.`}
          />
        )}
      </ChartContainer>
    </div>
  );
}
