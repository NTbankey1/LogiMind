import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Database } from 'lucide-react';
import type { DatasetSummary } from '../types';
import { getDatasetKindLabel } from '../utils/format';

export function DatasetSelector({
  datasets,
  selectedId,
  onSelect,
  disabled = false,
}: {
  datasets: DatasetSummary[];
  selectedId: string;
  onSelect: (datasetId: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const selected = datasets.find((d) => d.dataset_id === selectedId) || datasets[0];

  useEffect(() => {
    const idx = datasets.findIndex((d) => d.dataset_id === selectedId);
    if (idx >= 0) setActiveIndex(idx);
  }, [datasets, selectedId, open]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  useEffect(() => {
    if (open && listRef.current) {
      const activeEl = listRef.current.querySelector(`[data-index="${activeIndex}"]`);
      if (activeEl && 'scrollIntoView' in activeEl) {
        (activeEl as HTMLElement).scrollIntoView({ block: 'nearest' });
      }
    }
  }, [open, activeIndex]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled || datasets.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setActiveIndex((i) => Math.min(datasets.length - 1, i + 1));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        setActiveIndex((i) => Math.max(0, i - 1));
      }
    } else if (e.key === 'Home' && open) {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End' && open) {
      e.preventDefault();
      setActiveIndex(datasets.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        const target = datasets[activeIndex];
        if (target) onSelect(target.dataset_id);
        setOpen(false);
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  const kindColor = (kind: DatasetSummary['dataset_kind']) => {
    if (kind === 'INFEASIBLE') return 'text-red-700';
    if (kind === 'EDGE_CASE') return 'text-amber-700';
    if (kind === 'REAL_WORLD') return 'text-emerald-700';
    return 'text-blue-700';
  };

  return (
    <div ref={containerRef} className="relative w-full sm:w-auto sm:min-w-[260px] sm:max-w-[340px]">
      <button
        type="button"
        disabled={disabled || datasets.length === 0}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Chọn bộ dữ liệu (dataset)"
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className="flex h-9 w-full items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white px-3 text-left text-xs transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <div className="flex min-w-0 items-center gap-2">
          <Database className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-mono font-semibold text-slate-900">
              {selected ? selected.dataset_id : 'Đang tải...'}
            </span>
            {selected && (
              <>
                <span className="hidden text-slate-300 sm:inline" aria-hidden="true">·</span>
                <span className={`hidden whitespace-nowrap font-medium sm:inline ${kindColor(selected.dataset_kind)}`}>
                  {selected.num_orders}đ / {selected.num_warehouses}k
                </span>
              </>
            )}
          </div>
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul
          ref={listRef}
          role="listbox"
          aria-label="Danh sách bộ dữ liệu"
          className="absolute right-0 z-40 mt-1.5 max-h-80 w-full min-w-[300px] max-w-[92vw] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
        >
          {datasets.map((d, idx) => {
            const isSelected = d.dataset_id === selectedId;
            const isActive = idx === activeIndex;
            return (
              <li
                key={d.dataset_id}
                role="option"
                data-index={idx}
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  onSelect(d.dataset_id);
                  setOpen(false);
                }}
                className={`flex cursor-pointer items-start justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors ${
                  isSelected
                    ? 'bg-blue-50 text-blue-950'
                    : isActive
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-slate-900">{d.dataset_id}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className={`text-[11px] font-medium ${kindColor(d.dataset_kind)}`}>
                      {getDatasetKindLabel(d.dataset_kind)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    {d.num_orders} đơn · {d.num_warehouses} kho · {d.num_skus} SKU · Tổng NL: {d.total_capacity}
                  </p>
                </div>
                {isSelected && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
