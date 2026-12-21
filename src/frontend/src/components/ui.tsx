import React, { useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  X,
  XCircle,
} from 'lucide-react';
import type { RunStatus } from '../types';
import {
  formatInteger,
  formatPercent,
  getStatusLabel,
  getUtilizationLabel,
  getUtilizationTone,
} from '../utils/format';

export function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'neutral',
  footerVisual,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: 'neutral' | 'blue' | 'green' | 'amber' | 'red';
  footerVisual?: React.ReactNode;
}) {
  const iconStyles: Record<typeof tone, string> = {
    neutral: 'bg-slate-100 text-slate-600',
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-600',
  };

  return (
    <div className="surface-card flex flex-col rounded-2xl p-5 transition-colors hover:border-slate-300/80">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[13px] font-medium text-slate-500">{label}</span>
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconStyles[tone]}`}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
      </div>
      <div className="mt-3 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
        {value}
      </div>
      {footerVisual && <div className="mt-3">{footerVisual}</div>}
      {sub && <p className="mt-2 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export function StatusBadge({
  status,
  compact = false,
}: {
  status: RunStatus | 'ASSIGNED' | 'UNASSIGNED' | 'INFEASIBLE_ORDER';
  compact?: boolean;
}) {
  if (status === 'ASSIGNED') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Đã phân bổ
      </span>
    );
  }
  if (status === 'UNASSIGNED') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Chưa phân bổ
      </span>
    );
  }
  if (status === 'INFEASIBLE_ORDER') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800">
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Không thể gán
      </span>
    );
  }

  const config: Record<RunStatus, { cls: string; Icon: React.ComponentType<{ className?: string }>; short: string }> = {
    OPTIMAL: {
      cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      Icon: CheckCircle2,
      short: 'OPTIMAL',
    },
    FEASIBLE: {
      cls: 'border-blue-200 bg-blue-50 text-blue-800',
      Icon: CheckCircle2,
      short: 'FEASIBLE',
    },
    NO_SOLUTION_FOUND: {
      cls: 'border-amber-200 bg-amber-50 text-amber-800',
      Icon: AlertTriangle,
      short: 'NO SOLUTION',
    },
    INFEASIBLE: {
      cls: 'border-red-200 bg-red-50 text-red-800',
      Icon: XCircle,
      short: 'INFEASIBLE',
    },
    ERROR: {
      cls: 'border-red-200 bg-red-50 text-red-800',
      Icon: AlertCircle,
      short: 'ERROR',
    },
  };
  const { cls, Icon, short } = config[status];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {compact ? short : getStatusLabel(status)}
    </span>
  );
}

export function ChartContainer({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`surface-card rounded-2xl ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-900/[0.05] px-5 py-4">
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-400 border border-slate-200">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h4 className="mt-3 text-sm font-semibold text-slate-900">{title}</h4>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Đã xảy ra lỗi',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
        <div>
          <p className="font-semibold">{title}</p>
          <p className="mt-0.5 text-xs text-red-800">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100 whitespace-nowrap shrink-0"
        >
          Thử lại
        </button>
      )}
    </div>
  );
}

export function LoadingSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Đang tải dữ liệu">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-5">
            <div className="h-3 w-24 rounded bg-slate-200" />
            <div className="mt-4 h-7 w-16 rounded bg-slate-200" />
            <div className="mt-3 h-2.5 w-32 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    </div>
  );
}

export function WarehouseUtilizationCard({
  warehouseId,
  name,
  used,
  capacity,
  skuCount,
  inStockSkuCount,
  totalUnits,
  hasRun,
  imageUrl,
  onClick,
}: {
  warehouseId: string;
  name: string;
  used: number;
  capacity: number;
  skuCount: number;
  inStockSkuCount: number;
  totalUnits: number;
  hasRun: boolean;
  imageUrl?: string;
  onClick?: () => void;
}) {
  const pct = capacity > 0 ? (used / capacity) * 100 : null;
  const tone = getUtilizationTone(hasRun ? pct : 0, capacity);
  const remaining = Math.max(0, capacity - used);

  const barColor: Record<typeof tone, string> = {
    normal: 'bg-emerald-500',
    warning: 'bg-amber-500',
    danger: 'bg-red-500',
    idle: 'bg-slate-300',
  };

  const labelColor: Record<typeof tone, string> = {
    normal: 'text-emerald-700',
    warning: 'text-amber-700',
    danger: 'text-red-700',
    idle: 'text-slate-500',
  };

  const displayLabel = hasRun ? getUtilizationLabel(pct, capacity) : capacity <= 0 ? 'Không khả dụng' : 'Chưa có phân bổ';

  const body = (
    <>
      {imageUrl && (
        <div className="relative h-32 w-full overflow-hidden bg-gradient-to-br from-slate-800 to-slate-950">
          <img
            src={imageUrl}
            alt={`Trung tâm kho ${name}`}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/35 to-slate-950/10" />
          <div className="absolute inset-x-3.5 bottom-3 flex items-end justify-between gap-2 text-white">
            <div className="min-w-0">
              <div className="font-mono text-[11px] font-semibold text-blue-200">{warehouseId}</div>
              <h4 className="truncate text-sm font-semibold leading-tight text-white">{name}</h4>
            </div>
            <span className="shrink-0 rounded-md border border-white/15 bg-slate-950/55 px-2 py-0.5 font-mono text-xs font-semibold text-white backdrop-blur-sm tabular-nums">
              {hasRun && pct !== null ? formatPercent(pct, 0) : capacity <= 0 ? '0%' : '—'}
            </span>
          </div>
        </div>
      )}

      <div className="p-4">
        {!imageUrl && (
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-slate-700">{warehouseId}</span>
                <span aria-hidden="true">·</span>
                <span className={`font-medium ${labelColor[tone]}`}>{displayLabel}</span>
              </div>
              <h4 className="mt-1 truncate text-sm font-semibold text-slate-900">{name}</h4>
            </div>
            <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums shrink-0">
              {hasRun && pct !== null ? formatPercent(pct, 0) : capacity <= 0 ? '0%' : '—'}
            </span>
          </div>
        )}

        <div className={imageUrl ? 'space-y-2' : 'mt-4 space-y-2'}>
          {imageUrl && (
            <div className="flex items-center justify-between text-[11px]">
              <span className={`font-medium ${labelColor[tone]}`}>{displayLabel}</span>
              <span className="font-mono text-slate-500 tabular-nums">
                {hasRun ? used : 0}/{capacity} đơn
              </span>
            </div>
          )}
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barColor[tone]}`}
              style={{ width: `${Math.min(100, Math.max(0, hasRun && pct !== null ? pct : 0))}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
            <span>
              Đã dùng: <strong className="font-mono font-semibold text-slate-900">{hasRun ? used : 0}</strong> /{' '}
              <span className="font-mono">{capacity}</span>
            </span>
            <span>
              Còn trống: <strong className="font-mono font-semibold text-slate-900">{hasRun ? remaining : capacity}</strong>
            </span>
          </div>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums">
          <span>{inStockSkuCount}/{skuCount} SKU có hàng</span>
          <span aria-hidden="true">·</span>
          <span>{formatInteger(totalUnits)} đv tồn</span>
        </div>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="surface-card-interactive group w-full overflow-hidden rounded-2xl text-left"
      >
        {body}
      </button>
    );
  }

  return <div className="surface-card overflow-hidden rounded-2xl">{body}</div>;
}

export function DetailDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        className="drawer-backdrop fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        aria-label="Đóng bảng chi tiết"
        onClick={onClose}
      />
      <div className="drawer-panel relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function PolicyInfoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Thông tin mô hình Policy A">
      <button
        type="button"
        className="drawer-backdrop fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        aria-label="Đóng hộp thoại thông tin"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Info className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Mô hình Policy A — LogiMind</h2>
              <p className="text-xs text-slate-500">Không chia nhỏ đơn hàng (Strict non-split allocation)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thông tin"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm text-slate-700 leading-relaxed">
          <p>
            Mỗi đơn hàng phải được gán <strong>trọn vẹn cho đúng một kho</strong>. Không hỗ trợ tách SKU của cùng một đơn sang nhiều kho khác nhau.
          </p>
          <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-5">
            <li><strong>Ràng buộc gán đơn:</strong> Mỗi đơn hàng xuất hiện đúng 1 lần trong phương án.</li>
            <li><strong>Ràng buộc năng lực:</strong> Số đơn gán vào kho j không vượt quá <code className="font-mono">capacity_orders[j]</code>.</li>
            <li><strong>Ràng buộc tồn kho:</strong> Tổng số lượng từng SKU xuất từ kho j không vượt quá <code className="font-mono">inventory[j, k]</code>.</li>
            <li><strong>Tuyến hợp lệ:</strong> Kho chỉ đủ điều kiện nếu có khóa trong <code className="font-mono">shipping_costs</code> của đơn hàng.</li>
            <li><strong>Đơn vị chi phí:</strong> Giá trị chi phí vận chuyển dùng đơn vị nội bộ của bộ dữ liệu (không quy đổi cố định VND).</li>
          </ul>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            <strong>Thuật toán:</strong> Baseline sử dụng Greedy Heuristic (chọn kho đủ điều kiện chi phí thấp nhất theo thứ tự mã đơn). MILP sử dụng bộ giải <strong>HiGHS (SciPy)</strong> để chứng minh tối ưu toàn cục hoặc vô nghiệm.
          </div>
        </div>
      </div>
    </div>
  );
}
