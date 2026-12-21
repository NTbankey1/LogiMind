import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Search,
  ShoppingCart,
  XCircle,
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
import { formatCost, formatInteger } from '../utils/format';
import { DetailDrawer, EmptyState, StatusBadge } from '../components/ui';
import { OrderVisualMatrix } from '../components/OrderVisualMatrix';
import { SkuBalanceChart } from '../components/VisualAnalytics';

type SortKey = 'order_id' | 'total_units' | 'eligible_count' | 'shipping_cost';

const PAGE_SIZE = 15;

export function OrdersPage({
  dataset,
  compareResult,
  latestMilp,
  latestBaseline,
  initialOrderId,
  onClearInitialOrder,
}: {
  dataset: DatasetDetail;
  compareResult: CompareResponse | null;
  latestMilp: RunPayload | null;
  latestBaseline: RunPayload | null;
  initialOrderId: string | null;
  onClearInitialOrder: () => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ASSIGNED' | 'UNASSIGNED' | 'INFEASIBLE_ORDER'>('ALL');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('order_id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(initialOrderId);

  useEffect(() => {
    if (initialOrderId) setSelectedOrderId(initialOrderId);
  }, [initialOrderId]);

  useEffect(() => {
    setPage(1);
  }, [dataset.dataset_id, search, statusFilter, warehouseFilter, sortKey, sortDir]);

  const activeRun = useMemo(() => {
    const milp = compareResult?.milp ?? latestMilp;
    const base = compareResult?.baseline ?? latestBaseline;
    if (milp && (milp.status === 'OPTIMAL' || milp.status === 'FEASIBLE')) {
      return { algorithm: 'MILP' as const, data: milp };
    }
    if (base && (base.status === 'OPTIMAL' || base.status === 'FEASIBLE')) {
      return { algorithm: 'BASELINE' as const, data: base };
    }
    if (milp) return { algorithm: 'MILP' as const, data: milp };
    if (base) return { algorithm: 'BASELINE' as const, data: base };
    return null;
  }, [compareResult, latestMilp, latestBaseline]);

  const hasFeasibleRun =
    !!activeRun && (activeRun.data.status === 'OPTIMAL' || activeRun.data.status === 'FEASIBLE');

  const allocMap = useMemo(() => {
    const map = new Map<string, { warehouse_id: string; shipping_cost: number }>();
    if (hasFeasibleRun) {
      activeRun.data.allocations.forEach((a) => {
        map.set(a.order_id, { warehouse_id: a.warehouse_id, shipping_cost: a.shipping_cost });
      });
    }
    return map;
  }, [activeRun, hasFeasibleRun]);

  const diagMap = useMemo(
    () => new Map(dataset.constraint_preview.order_diagnostics.map((d) => [d.order_id, d])),
    [dataset.constraint_preview]
  );

  const enrichedOrders = useMemo(() => {
    return dataset.orders.map((order) => {
      const diag = diagMap.get(order.order_id);
      const alloc = allocMap.get(order.order_id);
      const eligibleCount = diag?.eligible_count ?? 0;
      let status: 'ASSIGNED' | 'UNASSIGNED' | 'INFEASIBLE_ORDER' = 'UNASSIGNED';
      if (alloc) {
        status = 'ASSIGNED';
      } else if (
        eligibleCount === 0 ||
        (activeRun && activeRun.data.status === 'INFEASIBLE')
      ) {
        status = 'INFEASIBLE_ORDER';
      }

      return {
        order,
        diag,
        skuCount: Object.keys(order.items).length,
        totalUnits: Object.values(order.items).reduce((sum, q) => sum + q, 0),
        eligibleCount,
        assignedWarehouse: alloc?.warehouse_id ?? null,
        shippingCost: alloc?.shipping_cost ?? null,
        status,
      };
    });
  }, [dataset.orders, diagMap, allocMap, activeRun]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = enrichedOrders.filter((row) => {
      if (q && !row.order.order_id.toLowerCase().includes(q)) return false;
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (warehouseFilter !== 'ALL' && row.assignedWarehouse !== warehouseFilter) return false;
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'order_id') cmp = a.order.order_id.localeCompare(b.order.order_id);
      else if (sortKey === 'total_units') cmp = a.totalUnits - b.totalUnits;
      else if (sortKey === 'eligible_count') cmp = a.eligibleCount - b.eligibleCount;
      else if (sortKey === 'shipping_cost') {
        const ca = a.shippingCost ?? Number.POSITIVE_INFINITY;
        const cb = b.shippingCost ?? Number.POSITIVE_INFINITY;
        cmp = ca - cb;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [enrichedOrders, search, statusFilter, warehouseFilter, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const pagedRows = filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function toggleSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === 'order_id' ? 'asc' : 'desc');
    }
  }

  const selectedRow = useMemo(
    () => enrichedOrders.find((r) => r.order.order_id === selectedOrderId) ?? null,
    [enrichedOrders, selectedOrderId]
  );

  const skuNameMap = useMemo(
    () => new Map(dataset.skus.map((s) => [s.sku_id, s.name])),
    [dataset.skus]
  );

  const sortedWarehouses = useMemo(
    () => [...dataset.warehouses].sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id)),
    [dataset.warehouses]
  );

  function buildExplanation(row: (typeof enrichedOrders)[number]): string {
    if (row.assignedWarehouse) {
      const eligibleCosts = (row.diag?.warehouse_evaluations ?? [])
        .filter((ev) => ev.eligible && ev.shipping_cost !== null)
        .map((ev) => ({ wid: ev.warehouse_id, cost: ev.shipping_cost as number }))
        .sort((a, b) => a.cost - b.cost);
      const cheapest = eligibleCosts[0];
      const regret =
        cheapest && row.shippingCost !== null
          ? Math.round((row.shippingCost - cheapest.cost) * 1e6) / 1e6
          : 0;
      const regretNote =
        cheapest && regret > 0
          ? ` Cao hơn tuyến rẻ nhất (${cheapest.wid}: ${formatCost(cheapest.cost)}) đúng +${formatCost(regret)} — được đánh đổi để cân bằng năng lực/tồn kho và tối ưu chi phí toàn mạng lưới.`
          : cheapest
          ? ' Đây đồng thời là tuyến có chi phí thấp nhất trong các kho đủ điều kiện.'
          : '';
      return `Đơn hàng đã được phân bổ trọn vẹn cho kho ${row.assignedWarehouse} theo ${activeRun?.algorithm} với chi phí vận chuyển ${formatCost(row.shippingCost)}.${regretNote}`;
    }
    if (row.eligibleCount === 0) {
      return 'Không có kho nào trong bộ dữ liệu gốc thỏa mãn đồng thời tuyến vận chuyển, năng lực > 0 và đủ tồn kho cho toàn bộ SKU của đơn hàng này.';
    }
    if (activeRun?.data.status === 'INFEASIBLE') {
      if (dataset.constraint_preview.capacity_shortage > 0) {
        return `Đơn hàng có ${row.eligibleCount} kho đủ điều kiện riêng lẻ, nhưng toàn bộ bài toán vô nghiệm vì tổng năng lực kho (${dataset.constraint_preview.total_capacity}) nhỏ hơn tổng số đơn (${dataset.constraint_preview.total_orders}).`;
      }
      return `Đơn hàng có ${row.eligibleCount} kho đủ điều kiện riêng lẻ, nhưng bộ giải MILP chứng minh không tồn tại tổ hợp gán đồng thời thỏa mãn mọi ràng buộc Policy A.`;
    }
    if (activeRun?.data.diagnostics.failed_order_id === row.order.order_id) {
      return `Baseline Greedy đã dừng tại chính đơn hàng này vì các kho đủ điều kiện đã hết năng lực hoặc tồn kho còn lại sau các đơn trước đó.`;
    }
    return `Đơn hàng có ${row.eligibleCount} kho đủ điều kiện theo dữ liệu gốc. Chạy tối ưu phân bổ để gán kho cụ thể.`;
  }

  return (
    <div className="space-y-5">
      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Tìm kiếm mã đơn hàng"
              placeholder="Tìm mã đơn hàng..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            aria-label="Lọc theo trạng thái phân bổ"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="ASSIGNED">Đã phân bổ</option>
            <option value="UNASSIGNED">Chưa phân bổ</option>
            <option value="INFEASIBLE_ORDER">Không thể gán</option>
          </select>

          <select
            aria-label="Lọc theo kho được phân bổ"
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="ALL">Tất cả kho</option>
            {sortedWarehouses.map((w) => (
              <option key={w.warehouse_id} value={w.warehouse_id}>
                {w.warehouse_id} — {w.name}
              </option>
            ))}
          </select>
        </div>

        <div className="text-xs text-slate-500 tabular-nums">
          Hiển thị <strong className="font-mono text-slate-900">{filteredRows.length}</strong> /{' '}
          {dataset.orders.length} đơn
          {hasFeasibleRun && (
            <>
              <span className="mx-1.5 text-slate-300">·</span>
              <span>Nguồn: {activeRun?.algorithm}</span>
            </>
          )}
        </div>
      </div>

      {/* All-at-Once Interactive Order Visual Matrix */}
      <OrderVisualMatrix
        dataset={dataset}
        allocations={hasFeasibleRun ? activeRun!.data.allocations : []}
        compareAllocations={
          activeRun?.algorithm === 'MILP'
            ? (compareResult?.baseline ?? latestBaseline)?.allocations
            : undefined
        }
        algorithmLabel={activeRun?.algorithm ?? 'MILP'}
        onSelectOrder={(orderId) => setSelectedOrderId(orderId)}
        visibleOrderIds={
          search.trim() || statusFilter !== 'ALL' || warehouseFilter !== 'ALL'
            ? new Set(filteredRows.map((r) => r.order.order_id))
            : undefined
        }
      />

      {/* Main data table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {pagedRows.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('order_id')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        Mã đơn <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Số SKU</th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('total_units')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        Tổng SL <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('eligible_count')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        Số kho đủ điều kiện <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Kho phân bổ</th>
                    <th className="px-4 py-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('shipping_cost')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        Chi phí <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {pagedRows.map((row) => (
                    <tr
                      key={row.order.order_id}
                      tabIndex={0}
                      onClick={() => setSelectedOrderId(row.order.order_id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedOrderId(row.order.order_id);
                        }
                      }}
                      className="cursor-pointer transition-colors hover:bg-blue-50/40 focus-visible:bg-blue-50/60"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-blue-700">
                        {row.order.order_id}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">{row.skuCount}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-900">{row.totalUnits}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <div className="hidden items-center gap-0.5 sm:inline-flex" aria-hidden="true">
                            {sortedWarehouses.slice(0, 8).map((w) => {
                              const isAssigned = row.assignedWarehouse === w.warehouse_id;
                              const isElig = row.diag?.eligible_warehouses.includes(w.warehouse_id) ?? false;
                              return (
                                <span
                                  key={w.warehouse_id}
                                  title={`${w.warehouse_id}: ${isAssigned ? 'Đã gán' : isElig ? 'Đủ điều kiện' : 'Không đạt'}`}
                                  className={`h-2.5 w-2.5 rounded-[2px] ${
                                    isAssigned
                                      ? 'bg-blue-600'
                                      : isElig
                                      ? 'bg-emerald-400'
                                      : 'bg-slate-200'
                                  }`}
                                />
                              );
                            })}
                          </div>
                          <span
                            className={`font-mono font-medium ${
                              row.eligibleCount === 0
                                ? 'text-red-700'
                                : row.eligibleCount === 1
                                ? 'text-amber-700'
                                : 'text-slate-800'
                            }`}
                          >
                            {row.eligibleCount}/{dataset.warehouses.length}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-800">
                        {row.assignedWarehouse ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-slate-900">
                        {row.shippingCost !== null ? formatCost(row.shippingCost) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusBadge status={row.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3 text-xs text-slate-600">
                <span>
                  Trang <strong className="font-mono text-slate-900">{page}</strong> / {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Trang trước"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Trang sau"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="p-6">
            <EmptyState
              icon={ShoppingCart}
              title="Không có đơn hàng phù hợp"
              description="Thử xóa bộ lọc tìm kiếm, trạng thái hoặc kho phân bổ."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('ALL');
                    setWarehouseFilter('ALL');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Đặt lại bộ lọc
                </button>
              }
            />
          </div>
        )}
      </section>

      {/* Secondary analytical panel: Visual SKU demand vs supply balance */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="text-[15px] font-semibold text-slate-900">
            Cân đối nhu cầu đơn hàng và tổng tồn kho theo SKU
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Tổng hợp trực tiếp từ {dataset.orders.length} đơn và {dataset.warehouses.length} kho — hỗ trợ nhận diện nút thắt hàng hóa trước khi tối ưu.
          </p>
        </div>
        <div className="p-5 border-b border-slate-100">
          <SkuBalanceChart dataset={dataset} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-5 py-2.5 font-medium">SKU</th>
                <th className="px-5 py-2.5 text-right font-medium">Tổng nhu cầu</th>
                <th className="px-5 py-2.5 text-right font-medium">Tổng tồn kho</th>
                <th className="px-5 py-2.5 text-right font-medium">Chênh lệch</th>
                <th className="px-5 py-2.5 text-right font-medium">Kho có hàng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {dataset.constraint_preview.sku_balance.map((sku) => (
                <tr key={sku.sku_id}>
                  <td className="px-5 py-2.5">
                    <span className="font-mono font-semibold text-slate-900">{sku.sku_id}</span>
                    <span className="ml-2 text-slate-400">{sku.name}</span>
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono text-slate-800">
                    {formatInteger(sku.total_demand)}
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono text-slate-800">
                    {formatInteger(sku.total_stock)}
                  </td>
                  <td
                    className={`px-5 py-2.5 text-right font-mono font-semibold ${
                      sku.shortage > 0
                        ? 'text-red-700'
                        : sku.balance === 0
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {sku.balance > 0 ? `+${formatInteger(sku.balance)}` : formatInteger(sku.balance)}
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono text-slate-600">
                    {sku.warehouses_with_stock} / {dataset.warehouses.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Order Detail Drawer */}
      <DetailDrawer
        open={!!selectedRow}
        title={selectedRow ? `Chi tiết đơn ${selectedRow.order.order_id}` : ''}
        subtitle={
          selectedRow
            ? `${selectedRow.skuCount} SKU · ${selectedRow.totalUnits} đơn vị · ${selectedRow.eligibleCount}/${dataset.warehouses.length} kho đủ điều kiện`
            : ''
        }
        onClose={() => {
          setSelectedOrderId(null);
          onClearInitialOrder();
        }}
      >
        {selectedRow && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="space-y-1 text-xs">
                <div className="text-slate-500">Kho phân bổ</div>
                <div className="font-mono text-base font-semibold text-slate-900">
                  {selectedRow.assignedWarehouse ?? 'Chưa gán'}
                </div>
              </div>
              <div className="space-y-1 text-xs">
                <div className="text-slate-500">Chi phí vận chuyển</div>
                <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {selectedRow.shippingCost !== null ? formatCost(selectedRow.shippingCost) : 'N/A'}
                </div>
              </div>
              <StatusBadge status={selectedRow.status} />
            </div>

            {/* Explanation */}
            <section className="space-y-1.5">
              <h3 className="text-xs font-semibold text-slate-500">Giải thích phân bổ</h3>
              <p className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs leading-relaxed text-slate-700">
                {buildExplanation(selectedRow)}
              </p>
            </section>

            {/* Requested SKUs */}
            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-500">Danh sách SKU yêu cầu</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">SKU</th>
                      <th className="px-3 py-2 font-medium">Tên sản phẩm</th>
                      <th className="px-3 py-2 text-right font-medium">Số lượng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {Object.entries(selectedRow.order.items).map(([skuId, qty]) => (
                      <tr key={skuId}>
                        <td className="px-3 py-2 font-mono font-medium text-slate-900">{skuId}</td>
                        <td className="px-3 py-2 text-slate-600">{skuNameMap.get(skuId) ?? '—'}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                          {qty}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Route cost comparison bar chart */}
            {selectedRow.diag &&
              selectedRow.diag.warehouse_evaluations.some((ev) => ev.has_route && ev.shipping_cost !== null) && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500">
                    So sánh báo giá vận chuyển theo kho
                  </h3>
                  <div className="h-[180px] w-full rounded-lg border border-slate-200 bg-slate-50/40 p-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={selectedRow.diag.warehouse_evaluations
                          .filter((ev) => ev.has_route && ev.shipping_cost !== null)
                          .map((ev) => ({
                            name: ev.warehouse_id,
                            cost: ev.shipping_cost ?? 0,
                            isAssigned: selectedRow.assignedWarehouse === ev.warehouse_id,
                            eligible: ev.eligible,
                          }))}
                        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                        <Tooltip
                          formatter={(val) => [formatCost(Number(val)), 'Chi phí tuyến']}
                          contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                        />
                        <Bar dataKey="cost" radius={[4, 4, 0, 0]} maxBarSize={42}>
                          {selectedRow.diag.warehouse_evaluations
                            .filter((ev) => ev.has_route && ev.shipping_cost !== null)
                            .map((ev) => (
                              <Cell
                                key={ev.warehouse_id}
                                fill={
                                  selectedRow.assignedWarehouse === ev.warehouse_id
                                    ? '#2563EB'
                                    : ev.eligible
                                    ? '#10B981'
                                    : '#CBD5E1'
                                }
                              />
                            ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              )}

            {/* Warehouse Eligibility Matrix */}
            {selectedRow.diag && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500">
                  Đánh giá từng kho (dữ liệu gốc trước phân bổ)
                </h3>
                <div className="space-y-2">
                  {selectedRow.diag.warehouse_evaluations.map((ev) => {
                    const isAssigned = selectedRow.assignedWarehouse === ev.warehouse_id;
                    return (
                      <div
                        key={ev.warehouse_id}
                        className={`rounded-lg border p-3 text-xs ${
                          isAssigned
                            ? 'border-blue-300 bg-blue-50/40'
                            : ev.eligible
                            ? 'border-slate-200 bg-white'
                            : 'border-slate-200 bg-slate-50/80'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-slate-900">
                              {ev.warehouse_id}
                            </span>
                            <span className="text-slate-500">{ev.warehouse_name}</span>
                            {isAssigned && (
                              <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                Đã chọn
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 tabular-nums">
                            {ev.has_route && ev.shipping_cost !== null && (
                              <span className="font-mono text-slate-700">
                                Chi phí: <strong>{formatCost(ev.shipping_cost)}</strong>
                              </span>
                            )}
                            {ev.eligible ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Đủ điều kiện
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-red-700">
                                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                Không đạt
                              </span>
                            )}
                          </div>
                        </div>
                        {ev.blockers.length > 0 && (
                          <ul className="mt-2 space-y-0.5 text-[11px] text-red-700">
                            {ev.blockers.map((b, i) => (
                              <li key={i}>• {b.message}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
