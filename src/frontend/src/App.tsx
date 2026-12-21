import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  GitBranch,
  History,
  Info,
  LayoutDashboard,
  Menu,
  ShoppingCart,
  Warehouse,
  X,
} from 'lucide-react';
import {
  fetchDatasetDetail,
  fetchDatasets,
  fetchHealth,
  fetchRunDetail,
  fetchRuns,
  runCompareAllocation,
  runSingleAllocation,
} from './api';
import type {
  CompareResponse,
  DatasetDetail,
  DatasetSummary,
  NavPage,
  RunListItem,
  RunPayload,
} from './types';
import { DatasetSelector } from './components/DatasetSelector';
import { ErrorState, LoadingSkeleton, PolicyInfoModal } from './components/ui';
import { getProvenanceSummary, setActiveCurrency } from './utils/format';
import { DashboardPage } from './pages/DashboardPage';
import { WarehousesPage } from './pages/WarehousesPage';
import { OrdersPage } from './pages/OrdersPage';
import { OptimizationPage } from './pages/OptimizationPage';
import { ReportsPage } from './pages/ReportsPage';
import { HistoryPage } from './pages/HistoryPage';

const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    title: 'Tổng quan vận hành',
    description: 'Tổng quan hoạt động kho và hiệu quả phân bổ đơn hàng.',
    icon: LayoutDashboard,
  },
  {
    id: 'warehouses',
    label: 'Quản lý kho',
    title: 'Quản lý kho',
    description: 'Theo dõi năng lực xử lý, tồn kho và mức sử dụng của từng kho.',
    icon: Warehouse,
  },
  {
    id: 'orders',
    label: 'Đơn hàng',
    title: 'Đơn hàng',
    description: 'Quản lý đơn hàng và kiểm tra khả năng đáp ứng của các kho.',
    icon: ShoppingCart,
  },
  {
    id: 'optimization',
    label: 'Tối ưu phân bổ',
    title: 'Tối ưu phân bổ',
    description: 'Chạy và so sánh các thuật toán tối ưu chi phí vận chuyển.',
    icon: GitBranch,
  },
  {
    id: 'reports',
    label: 'Báo cáo',
    title: 'Báo cáo',
    description: 'Phân tích hiệu suất phân bổ và các chỉ số vận hành.',
    icon: BarChart3,
  },
  {
    id: 'history',
    label: 'Lịch sử',
    title: 'Lịch sử thí nghiệm',
    description: 'Theo dõi và so sánh các lần chạy tối ưu trước đây.',
    icon: History,
  },
];

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [dataset, setDataset] = useState<DatasetDetail | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingDataset, setLoadingDataset] = useState(false);
  const [dataError, setDataError] = useState('');
  const [initAttempt, setInitAttempt] = useState(0);
  const [detailAttempt, setDetailAttempt] = useState(0);

  const [algorithmChoice, setAlgorithmChoice] = useState<'COMPARE' | 'MILP' | 'BASELINE'>('COMPARE');
  const [timeLimit, setTimeLimit] = useState(30);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState('');
  const [compareResult, setCompareResult] = useState<CompareResponse | null>(null);

  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [historyError, setHistoryError] = useState('');
  const [latestMilp, setLatestMilp] = useState<RunPayload | null>(null);
  const [latestBaseline, setLatestBaseline] = useState<RunPayload | null>(null);

  // Cross-page inspection shortcuts
  const [inspectWarehouseId, setInspectWarehouseId] = useState<string | null>(null);
  const [inspectOrderId, setInspectOrderId] = useState<string | null>(null);

  const refreshRuns = useCallback(async () => {
    try {
      const list = await fetchRuns({ limit: 150 });
      setRuns(list);
      setHistoryError('');
      return list;
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Không tải được lịch sử từ Backend API');
      return [];
    }
  }, []);

  const hydrateLatestRunsForDataset = useCallback(async (datasetId: string) => {
    try {
      const dsRuns = await fetchRuns({ limit: 30, datasetId });
      const milpItem = dsRuns.find((r) => r.algorithm === 'MILP');
      const baseItem = dsRuns.find((r) => r.algorithm === 'BASELINE');
      const [mDetail, bDetail] = await Promise.all([
        milpItem ? fetchRunDetail(milpItem.run_id) : Promise.resolve(null),
        baseItem ? fetchRunDetail(baseItem.run_id) : Promise.resolve(null),
      ]);
      setLatestMilp(mDetail);
      setLatestBaseline(bDetail);
    } catch {
      setLatestMilp(null);
      setLatestBaseline(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoadingInit(true);
      setDataError('');
      try {
        await fetchHealth();
        const [dsList] = await Promise.all([fetchDatasets(), refreshRuns()]);
        if (!active) return;
        setDatasets(dsList);
        // Default to representative multi-warehouse benchmark (sample-medium: 20 orders, 4 warehouses, 5 SKUs)
        const preferred =
          dsList.find((d) => d.dataset_id === 'sample-medium') ||
          dsList.find((d) => d.dataset_id === 'sample-small') ||
          dsList[0];
        if (preferred) {
          setSelectedId(preferred.dataset_id);
        }
      } catch (err) {
        if (!active) return;
        setDataError(err instanceof Error ? err.message : 'Không thể kết nối Backend API');
      } finally {
        if (active) setLoadingInit(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [refreshRuns, initAttempt]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setLoadingDataset(true);
    setDataError('');
    setCompareResult(null);
    setRunError('');
    setLatestMilp(null);
    setLatestBaseline(null);
    setInspectWarehouseId(null);
    setInspectOrderId(null);

    fetchDatasetDetail(selectedId)
      .then(async (detail) => {
        if (!active) return;
        setActiveCurrency(
          typeof detail.metadata?.currency === 'string'
            ? detail.metadata.currency
            : selectedId === 'sample-medium' || selectedId.startsWith('sample-') || selectedId.startsWith('edge-')
            ? 'VND'
            : undefined
        );
        setDataset(detail);
        await hydrateLatestRunsForDataset(selectedId);
      })
      .catch((err) => {
        if (!active) return;
        setDataError(err instanceof Error ? err.message : 'Không tải được chi tiết dataset');
      })
      .finally(() => {
        if (active) setLoadingDataset(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, detailAttempt]);

  const executeRun = useCallback(
    async (mode: 'COMPARE' | 'MILP' | 'BASELINE') => {
      if (!selectedId) return;
      setRunning(true);
      setRunError('');
      try {
        let res: CompareResponse;
        if (mode === 'COMPARE') {
          res = await runCompareAllocation(selectedId, timeLimit);
        } else {
          const single = await runSingleAllocation(selectedId, mode, timeLimit);
          res = {
            dataset_id: selectedId,
            policy: 'A',
            baseline:
              mode === 'BASELINE'
                ? {
                    run_id: single.run_id,
                    status: single.status,
                    termination_reason: single.termination_reason,
                    shipping_cost: single.summary.shipping_cost,
                    assigned_orders: single.summary.assigned_orders,
                    unassigned_orders: single.summary.unassigned_orders,
                    solve_time_seconds: single.summary.solve_time_seconds,
                    summary: single.summary,
                    allocations: single.allocations,
                    warehouse_utilization: single.warehouse_utilization,
                    diagnostics: single.diagnostics,
                    created_at: single.created_at,
                  }
                : null,
            milp:
              mode === 'MILP'
                ? {
                    run_id: single.run_id,
                    status: single.status,
                    termination_reason: single.termination_reason,
                    shipping_cost: single.summary.shipping_cost,
                    assigned_orders: single.summary.assigned_orders,
                    unassigned_orders: single.summary.unassigned_orders,
                    solve_time_seconds: single.summary.solve_time_seconds,
                    summary: single.summary,
                    allocations: single.allocations,
                    warehouse_utilization: single.warehouse_utilization,
                    diagnostics: single.diagnostics,
                    created_at: single.created_at,
                  }
                : null,
            comparison: {
              cost_savings_absolute: null,
              cost_savings_pct: null,
              winner: 'NONE',
            },
          };
        }
        setCompareResult(res);
        await refreshRuns();
        await hydrateLatestRunsForDataset(selectedId);
      } catch (err) {
        setRunError(err instanceof Error ? err.message : 'Lỗi khi thực thi tối ưu');
      } finally {
        setRunning(false);
      }
    },
    [selectedId, timeLimit, refreshRuns, hydrateLatestRunsForDataset]
  );

  const currentNav = useMemo(
    () => NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0],
    [activePage]
  );

  const provenance = useMemo(() => {
    if (!dataset) return null;
    return getProvenanceSummary(dataset);
  }, [dataset]);

  function handleNavigate(page: NavPage) {
    setActivePage(page);
    setMobileMenuOpen(false);
  }

  function handleOpenWarehouse(warehouseId: string) {
    setInspectWarehouseId(warehouseId);
    setActivePage('warehouses');
  }

  function handleInspectOrder(orderId: string) {
    setInspectOrderId(orderId);
    setActivePage('orders');
  }

  return (
    <div className="flex min-h-screen bg-[#F4F6FA] text-slate-900 overflow-x-hidden">
      {/* Mobile / Tablet sidebar backdrop */}
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Đóng menu điều hướng"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        aria-label="Điều hướng chính"
        className={`fixed inset-y-0 left-0 z-40 flex w-[252px] flex-col border-r border-white/[0.06] bg-gradient-to-b from-[#090E1A] via-[#0D1424] to-[#11192C] text-slate-300 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/[0.07] px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_12px_rgba(37,99,235,0.35)]">
              <GitBranch className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-[15px] font-bold tracking-tight text-white">LogiMind</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Đóng thanh điều hướng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
          <div className="px-3 pb-2 text-[11px] font-medium text-slate-500">Không gian làm việc</div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleNavigate(item.id)}
                className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-white/[0.11] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    isActive ? 'text-blue-400' : 'text-slate-500 group-hover:text-slate-300'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.07] px-5 py-4 text-xs">
          <div className="font-medium text-slate-200">Policy A · Non-split</div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {datasets.length} datasets · {runs.length} thí nghiệm SQLite
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-900/[0.06] bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex whitespace-nowrap">
              <span>Workspace</span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span className="font-semibold text-slate-900">{currentNav.label}</span>
            </div>
            <span className="truncate text-sm font-semibold text-slate-900 sm:hidden">
              {currentNav.label}
            </span>
          </div>

          <div className="flex items-center gap-2.5 min-w-0">
            <DatasetSelector
              datasets={datasets}
              selectedId={selectedId}
              onSelect={setSelectedId}
              disabled={running}
            />
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              aria-label="Thông tin mô hình Policy A"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              <Info className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Page Container */}
        <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-4 py-6 sm:px-6 lg:px-8">
          {/* Page Header */}
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {currentNav.title}
              </h1>
              <p className="mt-1 text-sm text-slate-600">{currentNav.description}</p>
            </div>
            {activePage !== 'optimization' && activePage !== 'dashboard' && (
              <button
                type="button"
                onClick={() => handleNavigate('optimization')}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                Tối ưu phân bổ
              </button>
            )}
          </div>

          {provenance && (
            <div
              data-testid="dataset-provenance"
              className="mb-4 rounded-lg border border-slate-200 bg-white/80 px-4 py-2 text-[11px] text-slate-600"
            >
              <b className="text-slate-800">Nguồn dữ liệu:</b> {provenance.source} ·{' '}
              <b className="text-slate-800">Giấy phép:</b> {provenance.license} ·{' '}
              <b className="text-slate-800">Loại:</b> {provenance.kind}
              {provenance.scenario ? ` · Scenario: ${provenance.scenario}` : ''}
            </div>
          )}

          {dataError && (
            <div className="mb-5">
              <ErrorState
                title="Lỗi tải dữ liệu"
                message={dataError}
                onRetry={() => {
                  if (selectedId) setDetailAttempt((attempt) => attempt + 1);
                  else setInitAttempt((attempt) => attempt + 1);
                }}
              />
            </div>
          )}

          <div key={activePage} className="page-reveal flex-1">
            {loadingInit || loadingDataset || !dataset ? (
              <LoadingSkeleton />
            ) : activePage === 'dashboard' ? (
              <DashboardPage
                dataset={dataset}
                compareResult={compareResult}
                latestMilp={latestMilp}
                latestBaseline={latestBaseline}
                running={running}
                onRunCompare={() => {
                  void executeRun('COMPARE');
                }}
                onNavigate={handleNavigate}
                onOpenWarehouse={handleOpenWarehouse}
                onInspectOrder={handleInspectOrder}
                onSelectDataset={setSelectedId}
              />
            ) : activePage === 'warehouses' ? (
              <WarehousesPage
                dataset={dataset}
                compareResult={compareResult}
                latestMilp={latestMilp}
                latestBaseline={latestBaseline}
                initialSelectedWarehouseId={inspectWarehouseId}
                onClearInitialWarehouse={() => setInspectWarehouseId(null)}
                onInspectOrder={handleInspectOrder}
              />
            ) : activePage === 'orders' ? (
              <OrdersPage
                dataset={dataset}
                compareResult={compareResult}
                latestMilp={latestMilp}
                latestBaseline={latestBaseline}
                initialOrderId={inspectOrderId}
                onClearInitialOrder={() => setInspectOrderId(null)}
              />
            ) : activePage === 'optimization' ? (
              <OptimizationPage
                dataset={dataset}
                algorithmChoice={algorithmChoice}
                setAlgorithmChoice={setAlgorithmChoice}
                timeLimit={timeLimit}
                setTimeLimit={setTimeLimit}
                running={running}
                runError={runError}
                compareResult={compareResult}
                latestMilp={latestMilp}
                latestBaseline={latestBaseline}
                onRun={() => {
                  void executeRun(algorithmChoice);
                }}
                onInspectOrder={handleInspectOrder}
                onOpenWarehouse={handleOpenWarehouse}
              />
            ) : activePage === 'reports' ? (
              <ReportsPage
                dataset={dataset}
                compareResult={compareResult}
                latestMilp={latestMilp}
                latestBaseline={latestBaseline}
                runs={runs}
                onRefreshRuns={() => {
                  void refreshRuns();
                }}
                datasets={datasets}
                datasetsCount={datasets.length}
              />
            ) : (
              <HistoryPage
                runs={runs}
                datasets={datasets}
                historyError={historyError}
                onRefresh={() => {
                  void refreshRuns();
                }}
              />
            )}
          </div>

          <footer className="mt-10 border-t border-slate-200 pt-5 text-xs text-slate-500">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>LogiMind — Logistics Optimization Platform</span>
              <span>Policy A (strict non-split allocation) · Dữ liệu lưu trữ SQLite</span>
            </div>
          </footer>
        </main>
      </div>

      <PolicyInfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />
    </div>
  );
}
