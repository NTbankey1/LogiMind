import React, { useMemo, useState } from 'react';
import { Package, Search, Warehouse } from 'lucide-react';
import type { AllocationItem, CompareResponse, DatasetDetail, RunPayload } from '../types';
import {
  formatCost,
  formatInteger,
  formatPercent,
  getUtilizationLabel,
  getUtilizationTone,
} from '../utils/format';
import { ChartContainer, DetailDrawer, EmptyState, WarehouseUtilizationCard } from '../components/ui';
import { getWarehouseImage } from '../utils/media';
import { InventoryHeatmap } from '../components/InventoryHeatmap';

export function WarehousesPage({
  dataset,
  compareResult,
  latestMilp,
  latestBaseline,
  initialSelectedWarehouseId,
  onClearInitialWarehouse,
  onInspectOrder,
}: {
  dataset: DatasetDetail;
  compareResult: CompareResponse | null;
  latestMilp: RunPayload | null;
  latestBaseline: RunPayload | null;
  initialSelectedWarehouseId: string | null;
  onClearInitialWarehouse: () => void;
  onInspectOrder: (orderId: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'normal' | 'warning' | 'danger' | 'idle'>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedWarehouseId);

  const activeRun = useMemo(() => {
    const milp = compareResult?.milp ?? latestMilp;
    const base = compareResult?.baseline ?? latestBaseline;
    if (milp && (milp.status === 'OPTIMAL' || milp.status === 'FEASIBLE')) {
      return { algorithm: 'MILP' as const, data: milp };
    }
    if (base && (base.status === 'OPTIMAL' || base.status === 'FEASIBLE')) {
      return { algorithm: 'BASELINE' as const, data: base };
    }
    return null;
  }, [compareResult, latestMilp, latestBaseline]);

  const hasRun = !!activeRun;

  const allocsByWarehouse = useMemo(() => {
    const map = new Map<string, AllocationItem[]>();
    if (activeRun) {
      activeRun.data.allocations.forEach((a) => {
        const list = map.get(a.warehouse_id) ?? [];
        list.push(a);
        map.set(a.warehouse_id, list);
      });
    }
    return map;
  }, [activeRun]);

  const effectiveSelectedId = selectedId ?? initialSelectedWarehouseId;
  const selectedWarehouse = useMemo(
    () => dataset.warehouses.find((w) => w.warehouse_id === effectiveSelectedId) ?? null,
    [dataset.warehouses, effectiveSelectedId]
  );

  const skuNameMap = useMemo(
    () => new Map(dataset.skus.map((s) => [s.sku_id, s.name])),
    [dataset.skus]
  );

  const ordersMap = useMemo(
    () => new Map(dataset.orders.map((o) => [o.order_id, o])),
    [dataset.orders]
  );

  const summary = useMemo(() => {
    const totalCap = dataset.warehouses.reduce((sum, w) => sum + w.capacity_orders, 0);
    const totalUsed = hasRun ? activeRun.data.allocations.length : 0;
    const avgPct = totalCap > 0 ? (totalUsed / totalCap) * 100 : 0;
    const fullCount = hasRun
      ? dataset.warehouses.filter((w) => {
          const used = (allocsByWarehouse.get(w.warehouse_id) ?? []).length;
          return w.capacity_orders <= 0 || used >= w.capacity_orders;
        }).length
      : dataset.warehouses.filter((w) => w.capacity_orders <= 0).length;
    return { totalCap, totalUsed, remaining: Math.max(0, totalCap - totalUsed), avgPct, fullCount };
  }, [dataset.warehouses, hasRun, activeRun, allocsByWarehouse]);

  const filteredWarehouses = useMemo(() => {
    return [...dataset.warehouses]
      .sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id))
      .filter((w) => {
        const q = search.trim().toLowerCase();
        if (q && !w.warehouse_id.toLowerCase().includes(q) && !w.name.toLowerCase().includes(q)) {
          return false;
        }
        const used = (allocsByWarehouse.get(w.warehouse_id) ?? []).length;
        const pct = w.capacity_orders > 0 ? (used / w.capacity_orders) * 100 : null;
        const tone = getUtilizationTone(hasRun ? pct : 0, w.capacity_orders);
        if (statusFilter !== 'ALL' && tone !== statusFilter) return false;
        return true;
      });
  }, [dataset.warehouses, search, statusFilter, allocsByWarehouse, hasRun]);

  const selectedAllocs = selectedWarehouse ? allocsByWarehouse.get(selectedWarehouse.warehouse_id) ?? [] : [];
  const selectedRemainingStock =
    selectedWarehouse && activeRun?.data.diagnostics.remaining_stock
      ? activeRun.data.diagnostics.remaining_stock[selectedWarehouse.warehouse_id] ?? null
      : null;

  const selectedEligibleOrdersCount = useMemo(() => {
    if (!selectedWarehouse) return 0;
    return dataset.constraint_preview.order_diagnostics.filter((o) =>
      o.eligible_warehouses.includes(selectedWarehouse.warehouse_id)
    ).length;
  }, [dataset.constraint_preview, selectedWarehouse]);

  return (
    <div className="space-y-5">
      {/* Summary bar */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Tổng công suất hệ thống</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.totalCap} <span className="font-sans text-xs font-normal text-slate-500">đơn</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Đã sử dụng {hasRun ? `(${activeRun?.algorithm})` : ''}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {hasRun ? summary.totalUsed : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Tỷ lệ lấp đầy chung</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {hasRun ? formatPercent(summary.avgPct, 1) : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Kho đầy / không khả dụng</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.fullCount} / {dataset.warehouses.length}
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Tìm kiếm kho theo mã hoặc tên"
            placeholder="Tìm mã hoặc tên kho..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Lọc trạng thái sử dụng kho">
          {[
            ['ALL', 'Tất cả'],
            ['normal', 'Bình thường'],
            ['warning', 'Cao (≥75%)'],
            ['danger', 'Đầy / Quá tải'],
            ['idle', 'Chưa dùng'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key as typeof statusFilter)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Cards grid */}
      {filteredWarehouses.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredWarehouses.map((w) => {
            const allocs = allocsByWarehouse.get(w.warehouse_id) ?? [];
            const invValues = Object.values(w.inventory);
            const inStockSkuCount = invValues.filter((v) => v > 0).length;
            const totalUnits = invValues.reduce((sum, v) => sum + v, 0);
            return (
              <WarehouseUtilizationCard
                key={w.warehouse_id}
                warehouseId={w.warehouse_id}
                name={w.name}
                used={allocs.length}
                capacity={w.capacity_orders}
                skuCount={dataset.skus.length}
                inStockSkuCount={inStockSkuCount}
                totalUnits={totalUnits}
                hasRun={hasRun}
                imageUrl={getWarehouseImage(w.warehouse_id)}
                onClick={() => setSelectedId(w.warehouse_id)}
              />
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={Warehouse}
          title="Không tìm thấy kho phù hợp"
          description="Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc mức sử dụng năng lực."
          action={
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('ALL');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Xóa bộ lọc
            </button>
          }
        />
      )}

      {/* Warehouse x SKU Inventory Pressure Heatmap */}
      <ChartContainer
        title="Bản đồ nhiệt tồn kho theo kho và SKU"
        subtitle={
          hasRun
            ? `Hiển thị lượng tồn kho còn lại / ban đầu theo kết quả ${activeRun?.algorithm}`
            : 'Hiển thị lượng tồn kho ban đầu trên toàn mạng lưới kho'
        }
      >
        <InventoryHeatmap
          dataset={dataset}
          remainingStock={activeRun?.data.diagnostics.remaining_stock ?? null}
          algorithmLabel={activeRun?.algorithm}
          onSelectWarehouse={(wid) => setSelectedId(wid)}
        />
      </ChartContainer>

      {/* Warehouse Detail Drawer */}
      <DetailDrawer
        open={!!selectedWarehouse}
        title={selectedWarehouse ? `${selectedWarehouse.warehouse_id} — ${selectedWarehouse.name}` : ''}
        subtitle={
          selectedWarehouse
            ? `Dataset: ${dataset.dataset_id}${hasRun ? ` · Kết quả ${activeRun?.algorithm}` : ' · Chưa có phân bổ'}`
            : ''
        }
        onClose={() => {
          setSelectedId(null);
          onClearInitialWarehouse();
        }}
      >
        {selectedWarehouse && (
          <div className="space-y-6">
            <div className="relative h-36 w-full overflow-hidden rounded-xl bg-slate-900">
              <img
                src={getWarehouseImage(selectedWarehouse.warehouse_id)}
                alt={`Hình ảnh ${selectedWarehouse.name}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-900/20 to-transparent" />
              <div className="absolute bottom-3 left-4 text-white">
                <div className="font-mono text-xs text-blue-200">{selectedWarehouse.warehouse_id}</div>
                <div className="text-base font-semibold">{selectedWarehouse.name}</div>
              </div>
            </div>
            {/* Capacity breakdown */}
            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-500">Năng lực xử lý đơn</h3>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Tối đa</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                    {selectedWarehouse.capacity_orders}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Đã phân bổ</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold text-blue-700 tabular-nums">
                    {hasRun ? selectedAllocs.length : 0}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Còn trống</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                    {Math.max(0, selectedWarehouse.capacity_orders - (hasRun ? selectedAllocs.length : 0))}
                  </div>
                </div>
              </div>
              {(() => {
                const pct =
                  selectedWarehouse.capacity_orders > 0
                    ? (selectedAllocs.length / selectedWarehouse.capacity_orders) * 100
                    : null;
                const tone = getUtilizationTone(hasRun ? pct : 0, selectedWarehouse.capacity_orders);
                const barCls =
                  tone === 'danger' ? 'bg-red-500' : tone === 'warning' ? 'bg-amber-500' : tone === 'normal' ? 'bg-emerald-500' : 'bg-slate-300';
                return (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>{hasRun ? getUtilizationLabel(pct, selectedWarehouse.capacity_orders) : 'Chưa chạy phân bổ'}</span>
                      <span className="font-mono tabular-nums">
                        {hasRun && pct !== null ? formatPercent(pct, 1) : '—'}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${barCls}`}
                        style={{ width: `${Math.min(100, hasRun && pct !== null ? pct : 0)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Số đơn đủ điều kiện (theo dữ liệu gốc):{' '}
                      <strong className="font-mono text-slate-800">{selectedEligibleOrdersCount}</strong> / {dataset.orders.length} đơn
                    </p>
                  </div>
                );
              })()}
            </section>

            {/* SKU Inventory */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-500">Tồn kho theo SKU</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">SKU</th>
                      <th className="px-3 py-2 text-right font-medium">Ban đầu</th>
                      {hasRun && <th className="px-3 py-2 text-right font-medium">Đã dùng</th>}
                      {hasRun && <th className="px-3 py-2 text-right font-medium">Còn lại</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {Object.entries(selectedWarehouse.inventory)
                      .sort(([a], [b]) => a.localeCompare(b))
                      .map(([skuId, initQty]) => {
                        const remQty = selectedRemainingStock ? (selectedRemainingStock[skuId] ?? initQty) : initQty;
                        const usedQty = initQty - remQty;
                        return (
                          <tr key={skuId}>
                            <td className="px-3 py-2">
                              <span className="font-mono font-medium text-slate-900">{skuId}</span>
                              {skuNameMap.get(skuId) && (
                                <span className="ml-1.5 text-[11px] text-slate-400">
                                  {skuNameMap.get(skuId)}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-slate-800">
                              {formatInteger(initQty)}
                            </td>
                            {hasRun && (
                              <td className="px-3 py-2 text-right font-mono text-slate-600">
                                {formatInteger(usedQty)}
                              </td>
                            )}
                            {hasRun && (
                              <td
                                className={`px-3 py-2 text-right font-mono font-semibold ${
                                  remQty === 0 ? 'text-amber-700' : 'text-emerald-700'
                                }`}
                              >
                                {formatInteger(remQty)}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Assigned Orders */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-500">
                Đơn hàng được phân bổ ({selectedAllocs.length})
              </h3>
              {hasRun && selectedAllocs.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-medium">Mã đơn</th>
                        <th className="px-3 py-2 font-medium">SKU</th>
                        <th className="px-3 py-2 text-right font-medium">Chi phí</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {selectedAllocs.map((a) => {
                        const ord = ordersMap.get(a.order_id);
                        return (
                          <tr
                            key={a.order_id}
                            className="cursor-pointer hover:bg-blue-50/40"
                            onClick={() => {
                              setSelectedId(null);
                              onClearInitialWarehouse();
                              onInspectOrder(a.order_id);
                            }}
                          >
                            <td className="px-3 py-2 font-mono font-semibold text-blue-700">
                              {a.order_id}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {ord
                                ? Object.entries(ord.items)
                                    .map(([k, v]) => `${k} ×${v}`)
                                    .join(', ')
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-medium text-slate-900">
                              {formatCost(a.shipping_cost)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  icon={Package}
                  title={hasRun ? 'Kho không được gán đơn nào' : 'Chưa có dữ liệu phân bổ'}
                  description={
                    hasRun
                      ? 'Thuật toán đã chọn các kho khác tối ưu hơn về chi phí hoặc ràng buộc.'
                      : 'Chạy tối ưu để xem danh sách đơn hàng được gán cho kho này.'
                  }
                />
              )}
            </section>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
