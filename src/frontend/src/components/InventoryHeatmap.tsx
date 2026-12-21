import React, { useMemo, useState } from 'react';
import type { DatasetDetail } from '../types';
import { formatInteger, formatPercent } from '../utils/format';

export function InventoryHeatmap({
  dataset,
  remainingStock,
  algorithmLabel,
  onSelectWarehouse,
}: {
  dataset: DatasetDetail;
  remainingStock: Record<string, Record<string, number>> | null;
  algorithmLabel?: string;
  onSelectWarehouse?: (warehouseId: string) => void;
}) {
  const [hoveredSku, setHoveredSku] = useState<string | null>(null);

  const warehouses = useMemo(
    () => [...dataset.warehouses].sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id)),
    [dataset.warehouses]
  );

  const skus = useMemo(
    () => [...dataset.skus].sort((a, b) => a.sku_id.localeCompare(b.sku_id)),
    [dataset.skus]
  );

  const skuBalanceMap = useMemo(
    () => new Map(dataset.constraint_preview.sku_balance.map((s) => [s.sku_id, s])),
    [dataset.constraint_preview]
  );

  function cellTone(initQty: number, remQty: number): { bg: string; bar: string } {
    if (initQty <= 0) return { bg: 'bg-slate-100 text-slate-400', bar: 'bg-slate-300' };
    if (!remainingStock) return { bg: 'bg-blue-50/50 text-slate-800', bar: 'bg-blue-500' };
    const pctLeft = (remQty / initQty) * 100;
    if (remQty === 0) return { bg: 'bg-red-100 text-red-900 font-semibold', bar: 'bg-red-500' };
    if (pctLeft <= 25) return { bg: 'bg-amber-100 text-amber-900 font-medium', bar: 'bg-amber-500' };
    if (pctLeft <= 60) return { bg: 'bg-blue-50 text-blue-900', bar: 'bg-blue-500' };
    return { bg: 'bg-emerald-50 text-emerald-900', bar: 'bg-emerald-500' };
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          {remainingStock
            ? `Thanh mức tồn hiển thị lượng còn lại / tồn ban đầu sau phân bổ ${algorithmLabel ?? ''}.`
            : 'Tồn kho ban đầu theo từng cặp kho và SKU kèm tỷ lệ bao phủ nhu cầu toàn hệ thống.'}
        </span>
        {remainingStock && (
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-emerald-50 border border-emerald-200" aria-hidden="true" /> &gt;60% còn
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-blue-50 border border-blue-200" aria-hidden="true" /> 26–60%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-amber-100 border border-amber-200" aria-hidden="true" /> 1–25%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-red-100 border border-red-200" aria-hidden="true" /> Cạn kho (0)
            </span>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full border-separate border-spacing-0 text-left text-xs tabular-nums">
          <thead className="bg-slate-50">
            <tr>
              <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-700 whitespace-nowrap">
                Kho
              </th>
              {skus.map((s) => (
                <th
                  key={s.sku_id}
                  onMouseEnter={() => setHoveredSku(s.sku_id)}
                  onMouseLeave={() => setHoveredSku(null)}
                  className={`border-b border-slate-200 px-3 py-2.5 text-center font-mono font-semibold whitespace-nowrap transition-colors ${
                    hoveredSku === s.sku_id ? 'bg-blue-50 text-blue-800' : 'text-slate-700'
                  }`}
                >
                  <div>{s.sku_id}</div>
                  <div className="font-sans text-[10px] font-normal text-slate-400 truncate max-w-[90px] mx-auto">
                    {s.name}
                  </div>
                </th>
              ))}
              <th className="border-b border-l border-slate-200 px-3 py-2.5 text-right font-semibold text-slate-700 whitespace-nowrap">
                Tổng kho
              </th>
            </tr>
          </thead>
          <tbody>
            {warehouses.map((w) => {
              let whInitTotal = 0;
              let whRemTotal = 0;
              return (
                <tr key={w.warehouse_id} className="group">
                  <td className="sticky left-0 z-[1] border-b border-r border-slate-100 bg-white px-3 py-2 group-hover:bg-blue-50/30 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectWarehouse?.(w.warehouse_id)}
                      className="font-mono font-semibold text-blue-700 hover:underline"
                    >
                      {w.warehouse_id}
                    </button>
                  </td>
                  {skus.map((s) => {
                    const initQty = w.inventory[s.sku_id] ?? 0;
                    const remQty = remainingStock ? (remainingStock[w.warehouse_id]?.[s.sku_id] ?? initQty) : initQty;
                    const usedQty = initQty - remQty;
                    const pctLeft = initQty > 0 ? Math.max(0, Math.min(100, (remQty / initQty) * 100)) : 0;
                    const pctUsed = initQty > 0 ? (usedQty / initQty) * 100 : 0;
                    whInitTotal += initQty;
                    whRemTotal += remQty;
                    const tone = cellTone(initQty, remQty);

                    return (
                      <td
                        key={s.sku_id}
                        onMouseEnter={() => setHoveredSku(s.sku_id)}
                        onMouseLeave={() => setHoveredSku(null)}
                        title={
                          remainingStock
                            ? `${w.warehouse_id} · ${s.sku_id}: Ban đầu ${initQty}, đã dùng ${usedQty} (${formatPercent(pctUsed, 0)}), còn ${remQty}`
                            : `${w.warehouse_id} · ${s.sku_id}: Tồn kho ${initQty}`
                        }
                        className={`border-b border-white px-2.5 py-2 text-center font-mono transition-all ${
                          hoveredSku === s.sku_id ? 'brightness-95' : ''
                        } ${tone.bg}`}
                      >
                        {remainingStock ? (
                          <div>
                            <span>{formatInteger(remQty)}</span>
                            <span className="text-[10px] opacity-65">/{formatInteger(initQty)}</span>
                          </div>
                        ) : (
                          <div>{formatInteger(initQty)}</div>
                        )}
                        {initQty > 0 && (
                          <div className="mx-auto mt-1 h-1.5 w-12 overflow-hidden rounded-full bg-slate-900/10">
                            <div
                              className={`h-full rounded-full ${tone.bar}`}
                              style={{ width: `${remainingStock ? pctLeft : 100}%` }}
                            />
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="border-b border-l border-slate-100 px-3 py-2 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                    {remainingStock ? `${formatInteger(whRemTotal)}/${formatInteger(whInitTotal)}` : formatInteger(whInitTotal)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="bg-slate-50">
            <tr>
              <td className="sticky left-0 z-10 border-t border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                Cung / Cầu
              </td>
              {skus.map((s) => {
                const bal = skuBalanceMap.get(s.sku_id);
                const supply = bal?.total_stock ?? 0;
                const demand = bal?.total_demand ?? 0;
                const shortage = bal?.shortage ?? 0;
                const covPct = demand > 0 ? Math.min(100, (supply / demand) * 100) : 100;
                const ratioText = demand > 0 ? `${Math.round((supply / demand) * 100)}%` : '—';
                return (
                  <td key={s.sku_id} className="border-t border-slate-200 px-2.5 py-2 text-center">
                    <div
                      className={`font-mono text-[11px] font-semibold ${
                        shortage > 0 ? 'text-red-700' : demand > 0 && supply / demand <= 1.25 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatInteger(supply)}/{formatInteger(demand)}
                    </div>
                    <div className="mx-auto my-1 h-1.5 w-12 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${
                          shortage > 0 ? 'bg-red-500' : demand > 0 && supply / demand <= 1.25 ? 'bg-amber-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${covPct}%` }}
                      />
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">{ratioText}</div>
                  </td>
                );
              })}
              <td className="border-t border-l border-slate-200 px-3 py-2 text-right font-mono text-[11px] text-slate-500">
                Toàn mạng
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
