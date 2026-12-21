import React, { useMemo, useState } from 'react';
import {
  Database,
  Download,
  Eye,
  GitCompare,
  History,
  RefreshCw,
  X,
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
import type { DatasetSummary, RunListItem, RunPayload } from '../types';
import { fetchRunDetail } from '../api';
import {
  computeCostComparison,
  downloadCsv,
  formatCost,
  formatDuration,
  formatPercent,
  formatTimestamp,
  getTerminationLabel,
} from '../utils/format';
import { DetailDrawer, EmptyState, ErrorState, StatusBadge } from '../components/ui';

type SortOption = 'newest' | 'cost_asc' | 'cost_desc' | 'time_asc' | 'time_desc';

export function HistoryPage({
  runs,
  datasets,
  historyError,
  onRefresh,
}: {
  runs: RunListItem[];
  datasets: DatasetSummary[];
  historyError: string;
  onRefresh: () => void;
}) {
  const [datasetFilter, setDatasetFilter] = useState('ALL');
  const [algoFilter, setAlgoFilter] = useState<'ALL' | 'MILP' | 'BASELINE'>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [detailRun, setDetailRun] = useState<RunPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const currencyByDataset = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of datasets) {
      map.set(item.dataset_id, (item.currency || 'VND').toUpperCase());
    }
    return map;
  }, [datasets]);

  const currencyOf = (datasetId: string | null | undefined) =>
    (datasetId ? currencyByDataset.get(datasetId) : undefined) || 'VND';

  // Map latest baseline cost per dataset for reference column
  const latestBaselineByDataset = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of runs) {
      if (
        r.dataset_id &&
        r.algorithm === 'BASELINE' &&
        (r.status === 'OPTIMAL' || r.status === 'FEASIBLE') &&
        r.shipping_cost !== null &&
        !map.has(r.dataset_id)
      ) {
        map.set(r.dataset_id, r.shipping_cost);
      }
    }
    return map;
  }, [runs]);

  const filteredRuns = useMemo(() => {
    const list = runs.filter((r) => {
      if (datasetFilter !== 'ALL' && r.dataset_id !== datasetFilter) return false;
      if (algoFilter !== 'ALL' && r.algorithm !== algoFilter) return false;
      return true;
    });

    if (sortBy === 'cost_asc') {
      list.sort((a, b) => (a.shipping_cost ?? Infinity) - (b.shipping_cost ?? Infinity));
    } else if (sortBy === 'cost_desc') {
      list.sort((a, b) => (b.shipping_cost ?? -Infinity) - (a.shipping_cost ?? -Infinity));
    } else if (sortBy === 'time_asc') {
      list.sort((a, b) => a.solve_time_seconds - b.solve_time_seconds);
    } else if (sortBy === 'time_desc') {
      list.sort((a, b) => b.solve_time_seconds - a.solve_time_seconds);
    }
    return list;
  }, [runs, datasetFilter, algoFilter, sortBy]);

  function toggleCompareSelect(runId: string) {
    setSelectedIds((prev) => {
      if (prev.includes(runId)) return prev.filter((id) => id !== runId);
      if (prev.length >= 2) return [prev[1], runId];
      return [...prev, runId];
    });
  }

  async function handleViewDetail(runId: string) {
    setLoadingDetail(true);
    setDetailError('');
    try {
      const data = await fetchRunDetail(runId);
      setDetailRun(data);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Không tải được chi tiết lần chạy');
    } finally {
      setLoadingDetail(false);
    }
  }

  function handleExportDetailCsv(run: RunPayload) {
    const headers = ['run_id', 'dataset_id', 'algorithm', 'order_id', 'warehouse_id', 'shipping_cost'];
    const rows = run.allocations.map((a) => [
      run.run_id,
      run.dataset_id ?? '',
      run.algorithm,
      a.order_id,
      a.warehouse_id,
      a.shipping_cost,
    ]);
    downloadCsv(`logimind-${run.run_id}-${run.algorithm.toLowerCase()}.csv`, headers, rows);
  }

  const comparedRuns = useMemo(() => {
    if (selectedIds.length !== 2) return null;
    const a = runs.find((r) => r.run_id === selectedIds[0]);
    const b = runs.find((r) => r.run_id === selectedIds[1]);
    if (!a || !b) return null;
    return [a, b] as const;
  }, [selectedIds, runs]);

  return (
    <div className="space-y-5">
      {/* Persistence notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-600">
        <div className="flex items-center gap-2.5">
          <Database className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
          <span>
            Lịch sử thí nghiệm được lưu trữ bền vững trong <strong className="font-mono text-slate-900">SQLite</strong> qua Backend API — không chỉ lưu tạm trên trình duyệt.
          </span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Tải lại
        </button>
      </div>

      {historyError && <ErrorState title="Lỗi tải lịch sử" message={historyError} onRetry={onRefresh} />}
      {detailError && <ErrorState title="Lỗi xem chi tiết" message={detailError} />}

      {/* Filter & sort bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Lọc lịch sử theo dataset"
            value={datasetFilter}
            onChange={(e) => setDatasetFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="ALL">Tất cả dataset</option>
            {datasets.map((d) => (
              <option key={d.dataset_id} value={d.dataset_id}>
                {d.dataset_id}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc lịch sử theo thuật toán"
            value={algoFilter}
            onChange={(e) => setAlgoFilter(e.target.value as typeof algoFilter)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="ALL">Tất cả thuật toán</option>
            <option value="MILP">MILP</option>
            <option value="BASELINE">BASELINE</option>
          </select>

          <select
            aria-label="Sắp xếp lịch sử"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="newest">Mới nhất</option>
            <option value="cost_asc">Chi phí tăng dần</option>
            <option value="cost_desc">Chi phí giảm dần</option>
            <option value="time_asc">Thời gian giải nhanh nhất</option>
            <option value="time_desc">Thời gian giải chậm nhất</option>
          </select>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
          <span>
            Chọn 2 thí nghiệm để so sánh ({selectedIds.length}/2)
          </span>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-blue-600 hover:underline"
            >
              Bỏ chọn
            </button>
          )}
        </div>
      </div>

      {/* Side-by-side 2-experiment comparison */}
      {comparedRuns && (() => {
        const [r1, r2] = comparedRuns;
        const diff =
          r1.shipping_cost !== null && r2.shipping_cost !== null
            ? r1.shipping_cost - r2.shipping_cost
            : null;
        return (
          <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-blue-700" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900">
                  So sánh trực tiếp 2 thí nghiệm
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                aria-label="Đóng so sánh thí nghiệm"
                className="rounded-lg border border-blue-200 bg-white p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="overflow-x-auto rounded-lg border border-blue-100 bg-white lg:col-span-7">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="border-b border-slate-100 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Chỉ số</th>
                      <th className="px-4 py-2.5 font-mono font-semibold text-slate-900">{r1.run_id}</th>
                      <th className="px-4 py-2.5 font-mono font-semibold text-slate-900">{r2.run_id}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="px-4 py-2 text-slate-600">Dataset</td>
                      <td className="px-4 py-2 font-mono">{r1.dataset_id}</td>
                      <td className="px-4 py-2 font-mono">{r2.dataset_id}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 text-slate-600">Thuật toán</td>
                      <td className="px-4 py-2 font-mono font-semibold">{r1.algorithm}</td>
                      <td className="px-4 py-2 font-mono font-semibold">{r2.algorithm}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 text-slate-600">Trạng thái</td>
                      <td className="px-4 py-2"><StatusBadge status={r1.status} compact /></td>
                      <td className="px-4 py-2"><StatusBadge status={r2.status} compact /></td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 text-slate-600">Tổng chi phí</td>
                      <td className="px-4 py-2 font-mono font-semibold">{formatCost(r1.shipping_cost, currencyOf(r1.dataset_id))}</td>
                      <td className="px-4 py-2 font-mono font-semibold">{formatCost(r2.shipping_cost, currencyOf(r2.dataset_id))}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 text-slate-600">Đơn đã / chưa phân bổ</td>
                      <td className="px-4 py-2 font-mono">{r1.assigned_orders} / {r1.unassigned_orders}</td>
                      <td className="px-4 py-2 font-mono">{r2.assigned_orders} / {r2.unassigned_orders}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 text-slate-600">Số kho sử dụng</td>
                      <td className="px-4 py-2 font-mono">{r1.warehouses_used}</td>
                      <td className="px-4 py-2 font-mono">{r2.warehouses_used}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 text-slate-600">Thời gian giải</td>
                      <td className="px-4 py-2 font-mono">{formatDuration(r1.solve_time_seconds)}</td>
                      <td className="px-4 py-2 font-mono">{formatDuration(r2.solve_time_seconds)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {(r1.shipping_cost !== null || r2.shipping_cost !== null) && (
                <div className="rounded-lg border border-blue-100 bg-white p-3 lg:col-span-5">
                  <div className="mb-1 text-[11px] font-semibold text-slate-500">
                    Biểu đồ chi phí đối chiếu
                  </div>
                  <div className="h-[200px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={[
                          {
                            name: `${r1.algorithm} (${r1.run_id.slice(-4)})`,
                            cost: r1.shipping_cost ?? 0,
                            currency: currencyOf(r1.dataset_id),
                            fill: '#2563EB',
                          },
                          {
                            name: `${r2.algorithm} (${r2.run_id.slice(-4)})`,
                            cost: r2.shipping_cost ?? 0,
                            currency: currencyOf(r2.dataset_id),
                            fill: '#64748B',
                          },
                        ]}
                        margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                        <Tooltip
                          formatter={(v, _name, item) => [
                            formatCost(
                              Number(v),
                              (item?.payload as { currency?: string } | undefined)?.currency
                            ),
                            'Tổng chi phí',
                          ]}
                          contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                        />
                        <Bar dataKey="cost" radius={[5, 5, 0, 0]} maxBarSize={56}>
                          <Cell fill="#2563EB" />
                          <Cell fill="#64748B" />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
            {diff !== null && r1.dataset_id === r2.dataset_id && (
              <p className="mt-2.5 text-xs text-slate-700 tabular-nums">
                Chênh lệch chi phí ({r1.run_id} − {r2.run_id}):{' '}
                <strong className="font-mono">{diff > 0 ? '+' : ''}{formatCost(diff, currencyOf(r1.dataset_id))}</strong>
                {r1.shipping_cost !== null && r1.shipping_cost > 0 && (
                  <span className="ml-1.5 text-slate-500">
                    ({formatPercent(((r1.shipping_cost - (r2.shipping_cost ?? 0)) / r1.shipping_cost) * 100, 2)})
                  </span>
                )}
              </p>
            )}
            {r1.dataset_id !== r2.dataset_id && (
              <p className="mt-2.5 text-xs text-amber-800">
                Lưu ý: Hai thí nghiệm chạy trên hai dataset khác nhau nên không quy đổi trực tiếp chênh lệch chi phí.
              </p>
            )}
          </section>
        );
      })()}

      {/* Visual Experiment Timeline Strip */}
      {(() => {
        const chartRuns = [...filteredRuns]
          .filter((r) => r.shipping_cost !== null)
          .slice(0, 20)
          .reverse()
          .map((r) => ({
            run_id: r.run_id,
            label: `${r.dataset_id?.replace('sample-', '').replace('edge-', 'e:') ?? 'run'} (${r.algorithm === 'MILP' ? 'M' : 'B'})`,
            cost: r.shipping_cost ?? 0,
            algorithm: r.algorithm,
            currency: currencyOf(r.dataset_id),
            timeMs: Math.round(r.solve_time_seconds * 1000 * 10) / 10,
          }));
        if (chartRuns.length < 2) return null;
        return (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[14px] font-semibold text-slate-900">
                  Biểu đồ chi phí các lần chạy gần nhất
                </h3>
                <p className="text-xs text-slate-500">
                  Xanh dương là MILP (HiGHS), xám là Baseline (Greedy) — nhấn vào từng cột để xem chi tiết nghiệm.
                </p>
              </div>
              <span className="text-[11px] text-slate-400 tabular-nums">{chartRuns.length} lượt giải khả thi</span>
            </div>
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartRuns} margin={{ top: 8, right: 12, left: -10, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} angle={-18} textAnchor="end" interval={0} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                    formatter={(v, _name, item) => [
                      formatCost(
                        Number(v),
                        (item?.payload as { currency?: string } | undefined)?.currency
                      ),
                      'Tổng chi phí',
                    ]}
                    labelFormatter={(_label, payload) => {
                      const row = payload?.[0]?.payload;
                      return row ? `${row.run_id} · ${row.algorithm} · ${row.timeMs} ms` : '';
                    }}
                  />
                  <Bar
                    dataKey="cost"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                    className="cursor-pointer"
                    onClick={(entry) => {
                      const id = (entry as unknown as { payload?: { run_id?: string }; run_id?: string })?.payload?.run_id
                        ?? (entry as unknown as { run_id?: string })?.run_id;
                      if (id) void handleViewDetail(id);
                    }}
                  >
                    {chartRuns.map((entry) => (
                      <Cell key={entry.run_id} fill={entry.algorithm === 'MILP' ? '#2563EB' : '#64748B'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        );
      })()}

      {/* Experiments table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filteredRuns.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-3 font-medium">So sánh</th>
                  <th className="px-3 py-3 font-medium whitespace-nowrap">Experiment ID</th>
                  <th className="px-3 py-3 font-medium whitespace-nowrap">Dataset</th>
                  <th className="px-3 py-3 font-medium whitespace-nowrap">Thuật toán</th>
                  <th className="px-3 py-3 text-right font-medium whitespace-nowrap">Chi phí</th>
                  <th className="px-3 py-3 text-right font-medium whitespace-nowrap">Baseline gần nhất</th>
                  <th className="px-3 py-3 text-right font-medium whitespace-nowrap">Đơn gán / Chưa</th>
                  <th className="px-3 py-3 font-medium whitespace-nowrap">Trạng thái</th>
                  <th className="px-3 py-3 text-right font-medium whitespace-nowrap">Runtime</th>
                  <th className="px-3 py-3 font-medium whitespace-nowrap">Thời điểm</th>
                  <th className="px-3 py-3 text-right font-medium whitespace-nowrap">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {filteredRuns.map((run) => {
                  const baseRef = run.dataset_id ? latestBaselineByDataset.get(run.dataset_id) ?? null : null;
                  const comp =
                    run.algorithm === 'MILP' ? computeCostComparison(baseRef, run.shipping_cost) : null;
                  const checked = selectedIds.includes(run.run_id);
                  return (
                    <tr key={run.run_id} className={checked ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'}>
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCompareSelect(run.run_id)}
                          aria-label={`Chọn thí nghiệm ${run.run_id} để so sánh`}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-medium text-slate-900">
                        {run.run_id}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-700">
                        {run.dataset_id ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-slate-800">
                        {run.algorithm}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {formatCost(run.shipping_cost, currencyOf(run.dataset_id))}
                        {comp?.winner === 'MILP' && comp.pctDiff !== null && (
                          <span className="ml-1 text-[11px] font-normal text-emerald-700">
                            (−{formatPercent(comp.pctDiff, 1)})
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-slate-500">
                        {baseRef !== null ? formatCost(baseRef, currencyOf(run.dataset_id)) : 'N/A'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-slate-800">
                        {run.assigned_orders} / {run.unassigned_orders}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <StatusBadge status={run.status} compact />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-slate-600">
                        {formatDuration(run.solve_time_seconds)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-500">
                        {formatTimestamp(run.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleViewDetail(run.run_id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Xem
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6">
            <EmptyState
              icon={History}
              title="Chưa có lịch sử chạy phù hợp"
              description="Chạy tối ưu tại trang Dashboard hoặc Tối ưu phân bổ để lưu thí nghiệm vào cơ sở dữ liệu SQLite."
            />
          </div>
        )}
      </section>

      {/* Run Detail Drawer */}
      <DetailDrawer
        open={!!detailRun || loadingDetail}
        title={detailRun ? `Thí nghiệm ${detailRun.run_id}` : 'Đang tải chi tiết...'}
        subtitle={
          detailRun
            ? `${detailRun.dataset_id} · ${detailRun.algorithm} · ${formatTimestamp(detailRun.created_at)}`
            : ''
        }
        onClose={() => setDetailRun(null)}
      >
        {loadingDetail ? (
          <div className="py-12 text-center text-xs text-slate-500">Đang truy vấn SQLite...</div>
        ) : detailRun ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <StatusBadge status={detailRun.status} />
              {detailRun.allocations.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleExportDetailCsv(detailRun)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Xuất CSV
                </button>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs tabular-nums">
              <div>
                <dt className="text-slate-500">Tổng chi phí</dt>
                <dd className="mt-0.5 font-mono text-base font-semibold text-slate-900">
                  {formatCost(detailRun.summary.shipping_cost, currencyOf(detailRun.dataset_id))}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Thời gian giải</dt>
                <dd className="mt-0.5 font-mono text-base font-semibold text-slate-900">
                  {formatDuration(detailRun.summary.solve_time_seconds)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Đơn đã phân bổ</dt>
                <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                  {detailRun.summary.assigned_orders} / {detailRun.summary.total_orders}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Lý do kết thúc</dt>
                <dd className="mt-0.5 text-slate-800">{getTerminationLabel(detailRun.termination_reason)}</dd>
              </div>
            </dl>

            {detailRun.warehouse_utilization.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500">Mức sử dụng kho</h3>
                <div className="space-y-2">
                  {detailRun.warehouse_utilization.map((u) => (
                    <div key={u.warehouse_id} className="rounded-lg border border-slate-200 p-3 text-xs">
                      <div className="flex items-center justify-between tabular-nums">
                        <span className="font-mono font-semibold text-slate-900">{u.warehouse_id}</span>
                        <span className="font-mono text-slate-700">
                          {u.used_capacity_orders} / {u.capacity_orders} đơn (
                          {u.utilization_pct !== null ? formatPercent(u.utilization_pct, 1) : 'N/A'})
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${Math.min(100, u.utilization_pct ?? 0)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {detailRun.allocations.length > 0 ? (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500">
                  Chi tiết phân bổ ({detailRun.allocations.length} đơn)
                </h3>
                <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="sticky top-0 border-b border-slate-100 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-medium">Mã đơn</th>
                        <th className="px-3 py-2 font-medium">Kho</th>
                        <th className="px-3 py-2 text-right font-medium">Chi phí</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detailRun.allocations.map((a) => (
                        <tr key={a.order_id}>
                          <td className="px-3 py-2 font-mono font-medium text-slate-900">{a.order_id}</td>
                          <td className="px-3 py-2 font-mono text-slate-700">{a.warehouse_id}</td>
                          <td className="px-3 py-2 text-right font-mono text-slate-900">{formatCost(a.shipping_cost, currencyOf(detailRun.dataset_id))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Lần chạy này không tạo ra danh sách phân bổ hợp lệ ({detailRun.status}).
              </p>
            )}
          </div>
        ) : null}
      </DetailDrawer>
    </div>
  );
}
