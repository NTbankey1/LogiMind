import type { DatasetKind, RunStatus } from '../types';

const CURRENCY_SYMBOLS: Record<string, string> = {
  VND: '₫',
  GBP: '£',
  BRL: 'R$',
  USD: '$',
  EUR: '€',
};

let activeCurrency = 'VND';

export function setActiveCurrency(currency: string | null | undefined): void {
  activeCurrency = (currency || 'VND').toUpperCase();
}

export function getActiveCurrency(): string {
  return activeCurrency;
}

export function formatCost(
  value: number | null | undefined,
  currency?: string | null
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  const number = new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
  const code = (currency || activeCurrency || 'VND').toUpperCase();
  if (code === 'VND') return `${number} ₫`;
  const symbol = CURRENCY_SYMBOLS[code] ?? code;
  return `${number} ${symbol}`;
}

export function formatInteger(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  return new Intl.NumberFormat('vi-VN').format(Math.round(value));
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  return `${new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)}%`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return 'N/A';
  if (seconds < 1) {
    return `${(seconds * 1000).toFixed(seconds < 0.01 ? 2 : 1)} ms`;
  }
  return `${seconds.toFixed(2)} s`;
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'N/A';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function getUtilizationTone(pct: number | null, capacity: number): 'normal' | 'warning' | 'danger' | 'idle' {
  if (capacity <= 0) return 'danger';
  if (pct === null || pct === 0) return 'idle';
  if (pct >= 100) return 'danger';
  if (pct >= 75) return 'warning';
  return 'normal';
}

export function getUtilizationLabel(pct: number | null, capacity: number): string {
  if (capacity <= 0) return 'Không khả dụng';
  if (pct === null || pct === 0) return 'Chưa sử dụng';
  if (pct > 100) return 'Vượt năng lực';
  if (pct === 100) return 'Đầy năng lực';
  if (pct >= 75) return 'Mức sử dụng cao';
  return 'Bình thường';
}

export function getDatasetKindLabel(kind: DatasetKind): string {
  switch (kind) {
    case 'BENCHMARK':
      return 'Benchmark tổng hợp';
    case 'EDGE_CASE':
      return 'Edge case kiểm thử';
    case 'INFEASIBLE':
      return 'Bộ dữ liệu vô nghiệm';
    case 'REAL_WORLD':
      return 'Dữ liệu thực-derived';
  }
}

export function getDatasetOriginLabel(dataset: {
  is_synthetic?: boolean;
  metadata?: {
    source?: string;
    is_synthetic?: boolean;
    is_derived?: boolean;
    scenario_type?: string;
  };
}): string {
  const meta = dataset.metadata || {};
  if (meta.source) {
    if (meta.is_synthetic) return 'Thực-derived · mô phỏng';
    return meta.is_derived ? 'Thực-derived' : 'Thực quan sát';
  }
  if (meta.is_synthetic === true || dataset.is_synthetic) return 'Dữ liệu mô phỏng (synthetic)';
  return 'Dữ liệu tùy chỉnh';
}

export function getProvenanceSummary(dataset: {
  dataset_id?: string;
  is_synthetic?: boolean;
  metadata?: {
    source?: string;
    source_license?: string;
    scenario_type?: string;
    is_synthetic?: boolean;
    is_derived?: boolean;
  };
}): { source: string; license: string; kind: string; scenario: string | null } {
  const meta = dataset.metadata || {};
  if (meta.source) {
    const kind = meta.is_synthetic
      ? 'Synthetic / simulated'
      : meta.is_derived
      ? 'Real-world-derived'
      : 'Real-world observed';
    return {
      source: meta.source,
      license: meta.source_license || 'Xem docs/data-sources.md',
      kind,
      scenario: meta.scenario_type || null,
    };
  }
  if (meta.is_synthetic === true || dataset.is_synthetic) {
    return {
      source: 'Synthetic repository fixture',
      license: 'MIT License',
      kind: 'Synthetic',
      scenario: meta.scenario_type || 'synthetic_fixture',
    };
  }
  return {
    source: 'Custom / uploaded dataset',
    license: 'Không xác định',
    kind: 'Custom',
    scenario: meta.scenario_type || null,
  };
}

export function getStatusLabel(status: RunStatus): string {
  switch (status) {
    case 'OPTIMAL':
      return 'Tối ưu (Optimal)';
    case 'FEASIBLE':
      return 'Khả thi (Feasible)';
    case 'INFEASIBLE':
      return 'Vô nghiệm (Infeasible)';
    case 'NO_SOLUTION_FOUND':
      return 'Không tìm thấy lời giải';
    case 'ERROR':
      return 'Lỗi thực thi';
  }
}

export function getTerminationLabel(reason: string): string {
  switch (reason) {
    case 'OPTIMALITY_PROVEN':
      return 'Đã chứng minh tối ưu toàn cục';
    case 'HEURISTIC_COMPLETE':
      return 'Greedy hoàn tất phân bổ toàn bộ đơn';
    case 'BASELINE_FAILED':
      return 'Greedy bị tắc do hết kho phù hợp';
    case 'INFEASIBILITY_PROVEN':
      return 'Solver chứng minh bài toán vô nghiệm';
    case 'NO_ELIGIBLE_WAREHOUSE':
      return 'Có đơn không có kho nào đủ điều kiện';
    case 'TIME_LIMIT':
      return 'Chạm giới hạn thời gian giải';
    case 'SOLVER_ERROR':
      return 'Lỗi từ bộ giải MILP';
    case 'VALIDATION_ERROR':
      return 'Dữ liệu đầu vào không hợp lệ';
    case 'EXECUTION_ERROR':
      return 'Lỗi hệ thống khi thực thi';
    default:
      return reason || 'N/A';
  }
}

export function computeCostComparison(
  baselineCost: number | null | undefined,
  milpCost: number | null | undefined
): {
  absDiff: number | null;
  pctDiff: number | null;
  winner: 'MILP' | 'BASELINE' | 'TIE' | 'NONE';
  summaryText: string;
} {
  if (
    baselineCost === null ||
    baselineCost === undefined ||
    milpCost === null ||
    milpCost === undefined ||
    !Number.isFinite(baselineCost) ||
    !Number.isFinite(milpCost)
  ) {
    return {
      absDiff: null,
      pctDiff: null,
      winner: 'NONE',
      summaryText: 'Không đủ hai kết quả khả thi để so sánh chi phí.',
    };
  }
  const absDiff = Math.round((baselineCost - milpCost) * 1e6) / 1e6;
  const pctDiff = baselineCost > 0 ? ((baselineCost - milpCost) / baselineCost) * 100 : null;

  if (Math.abs(absDiff) < 1e-6) {
    return {
      absDiff: 0,
      pctDiff: baselineCost > 0 ? 0 : null,
      winner: 'TIE',
      summaryText: 'Hai thuật toán cho cùng tổng chi phí vận chuyển.',
    };
  }
  if (absDiff > 0) {
    return {
      absDiff,
      pctDiff,
      winner: 'MILP',
      summaryText: `MILP tiết kiệm ${formatCost(absDiff)}${pctDiff !== null ? ` (${formatPercent(pctDiff, 2)})` : ''} so với Baseline.`,
    };
  }
  return {
    absDiff,
    pctDiff,
    winner: 'BASELINE',
    summaryText: `MILP cao hơn Baseline ${formatCost(Math.abs(absDiff))}${pctDiff !== null ? ` (+${formatPercent(Math.abs(pctDiff), 2)})` : ''}.`,
  };
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM ensures Excel opens Vietnamese characters cleanly
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
