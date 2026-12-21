import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeCostComparison,
  downloadCsv,
  formatCost,
  formatDuration,
  formatInteger,
  formatPercent,
  formatTimestamp,
  getActiveCurrency,
  getDatasetKindLabel,
  getDatasetOriginLabel,
  getProvenanceSummary,
  getStatusLabel,
  getTerminationLabel,
  getUtilizationLabel,
  getUtilizationTone,
  setActiveCurrency,
} from './format';

afterEach(() => {
  setActiveCurrency('VND');
  vi.restoreAllMocks();
});

describe('format utilities', () => {
  it('formats costs according to the active dataset currency', () => {
    setActiveCurrency('VND');
    expect(getActiveCurrency()).toBe('VND');
    expect(formatCost(12)).toBe('12 ₫');
    expect(formatCost(12.5)).toBe('12,50 ₫');
    expect(formatCost(null)).toBe('N/A');

    setActiveCurrency('BRL');
    expect(formatCost(2371.2)).toBe('2.371,20 R$');
    setActiveCurrency('GBP');
    expect(formatCost(1602.75)).toBe('1.602,75 £');
    setActiveCurrency('JPY');
    expect(formatCost(100)).toBe('100 JPY');
    setActiveCurrency(undefined);
    expect(getActiveCurrency()).toBe('VND');
  });

  it('supports explicit currency override for cross-dataset rows', () => {
    setActiveCurrency('VND');
    expect(formatCost(1234.5, 'BRL')).toBe('1.234,50 R$');
    expect(formatCost(10, 'GBP')).toBe('10 £');
    expect(formatCost(12.5, 'VND')).toBe('12,50 ₫');
    expect(formatCost(5, 'USD')).toBe('5 $');
  });

  it('formats integers, percentages, durations and timestamps safely', () => {
    expect(formatInteger(1234.6)).toBe('1.235');
    expect(formatInteger(null)).toBe('N/A');
    expect(formatPercent(12.345, 2)).toBe('12,35%');
    expect(formatPercent(undefined)).toBe('N/A');
    expect(formatDuration(0.004)).toBe('4.00 ms');
    expect(formatDuration(0.2)).toBe('200.0 ms');
    expect(formatDuration(2.5)).toBe('2.50 s');
    expect(formatDuration(null)).toBe('N/A');
    expect(formatTimestamp(null)).toBe('N/A');
    expect(formatTimestamp('not-a-date')).toBe('not-a-date');
    expect(formatTimestamp('2026-12-22T10:30:00Z')).toMatch(/2026/);
  });

  it('classifies utilization and dataset/run/termination labels', () => {
    expect(getUtilizationTone(0, 10)).toBe('idle');
    expect(getUtilizationTone(50, 10)).toBe('normal');
    expect(getUtilizationTone(80, 10)).toBe('warning');
    expect(getUtilizationTone(100, 10)).toBe('danger');
    expect(getUtilizationTone(0, 0)).toBe('danger');
    expect(getUtilizationLabel(0, 0)).toBe('Không khả dụng');
    expect(getUtilizationLabel(null, 10)).toBe('Chưa sử dụng');
    expect(getUtilizationLabel(120, 10)).toBe('Vượt năng lực');
    expect(getUtilizationLabel(100, 10)).toBe('Đầy năng lực');
    expect(getUtilizationLabel(80, 10)).toBe('Mức sử dụng cao');
    expect(getUtilizationLabel(20, 10)).toBe('Bình thường');
    expect(getDatasetKindLabel('BENCHMARK')).toContain('Benchmark');
    expect(getDatasetKindLabel('EDGE_CASE')).toContain('Edge');
    expect(getDatasetKindLabel('INFEASIBLE')).toContain('vô nghiệm');
    expect(getDatasetKindLabel('REAL_WORLD')).toContain('thực');
    expect(getStatusLabel('OPTIMAL')).toContain('Optimal');
    expect(getStatusLabel('FEASIBLE')).toContain('Feasible');
    expect(getStatusLabel('INFEASIBLE')).toContain('Infeasible');
    expect(getStatusLabel('NO_SOLUTION_FOUND')).toContain('Không');
    expect(getStatusLabel('ERROR')).toContain('Lỗi');
    expect(getTerminationLabel('OPTIMALITY_PROVEN')).toContain('tối ưu');
    expect(getTerminationLabel('SOMETHING_ELSE')).toBe('SOMETHING_ELSE');
    expect(getTerminationLabel('')).toBe('N/A');
  });

  it('describes dataset origin and provenance for synthetic and real-world data', () => {
    expect(
      getDatasetOriginLabel({ is_synthetic: true, metadata: {} })
    ).toContain('synthetic');
    expect(
      getDatasetOriginLabel({
        is_synthetic: false,
        metadata: { source: 'UCI Online Retail', is_derived: false },
      })
    ).toBe('Thực quan sát');
    expect(
      getDatasetOriginLabel({
        is_synthetic: false,
        metadata: { source: 'Olist', is_derived: true },
      })
    ).toBe('Thực-derived');
    expect(
      getDatasetOriginLabel({
        is_synthetic: true,
        metadata: { source: 'Olist', is_synthetic: true },
      })
    ).toContain('mô phỏng');
    expect(getDatasetOriginLabel({ is_synthetic: false, metadata: {} })).toBe(
      'Dữ liệu tùy chỉnh'
    );

    const real = getProvenanceSummary({
      is_synthetic: false,
      metadata: {
        source: 'UCI Online Retail',
        source_license: 'CC BY 4.0',
        scenario_type: 'observed_data_subset',
        is_derived: false,
      },
    });
    expect(real).toEqual({
      source: 'UCI Online Retail',
      license: 'CC BY 4.0',
      kind: 'Real-world observed',
      scenario: 'observed_data_subset',
    });
    expect(
      getProvenanceSummary({
        is_synthetic: false,
        metadata: { source: 'Olist', is_derived: true },
      }).kind
    ).toBe('Real-world-derived');
    expect(
      getProvenanceSummary({
        is_synthetic: true,
        metadata: { source: 'Olist', is_synthetic: true },
      }).kind
    ).toBe('Synthetic / simulated');
    expect(
      getProvenanceSummary({ is_synthetic: true }).source
    ).toBe('Synthetic repository fixture');
    expect(
      getProvenanceSummary({ is_synthetic: false }).source
    ).toBe('Custom / uploaded dataset');
  });

  it('compares costs only when both algorithms produce feasible costs', () => {
    expect(computeCostComparison(null, 12).summaryText).toContain('Không đủ');
    expect(computeCostComparison(null, 12).winner).toBe('NONE');
    expect(computeCostComparison(10, 10).winner).toBe('TIE');
    expect(computeCostComparison(10, 10).absDiff).toBe(0);
    const saving = computeCostComparison(192.82, 172.14);
    expect(saving.winner).toBe('MILP');
    expect(saving.summaryText).toContain('tiết kiệm');
    const worse = computeCostComparison(10, 12);
    expect(worse.winner).toBe('BASELINE');
    expect(worse.summaryText).toContain('cao hơn');
    expect(computeCostComparison(0, 5).pctDiff).toBeNull();
  });

  it('downloads CSV with UTF-8 BOM and escaped cells', () => {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:mock');
    const revokeObjectURL = vi.fn();
    const click = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL,
    });
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation((node) => node);
    const removeSpy = vi.spyOn(document.body, 'removeChild').mockImplementation((node) => node);
    const createElementSpy = vi.spyOn(document, 'createElement').mockReturnValue({
      setAttribute: vi.fn(),
      click,
    } as unknown as HTMLElement);

    downloadCsv('test.csv', ['a', 'b'], [['x,y', 'line\nbreak'], ['quote"here', null]]);

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0];
    expect(blob.type).toContain('text/csv');
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock');
    expect(appendSpy).toHaveBeenCalled();
    expect(removeSpy).toHaveBeenCalled();
    expect(createElementSpy).toHaveBeenCalledWith('a');
  });
});
