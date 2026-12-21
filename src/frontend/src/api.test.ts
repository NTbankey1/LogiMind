import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchDatasetDetail,
  fetchDatasets,
  fetchHealth,
  fetchRunDetail,
  fetchRuns,
  runAllBenchmarks,
  runCompareAllocation,
  runSimulation,
  runSingleAllocation,
} from './api';

const fetchMock = vi.fn();

function response(data: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(data),
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('API client', () => {
  it('calls read endpoints and unwraps the data envelope', async () => {
    fetchMock.mockReturnValueOnce(response({ success: true, data: { status: 'UP' } }));
    await expect(fetchHealth()).resolves.toEqual({ status: 'UP' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/v1/health',
      expect.objectContaining({ headers: { 'Content-Type': 'application/json' } })
    );

    fetchMock.mockReturnValueOnce(response({ success: true, data: [] }));
    await fetchDatasets();
    expect(fetchMock).toHaveBeenLastCalledWith('/api/v1/datasets', expect.any(Object));

    fetchMock.mockReturnValueOnce(response({ success: true, data: { dataset_id: 'a b' } }));
    await fetchDatasetDetail('a b');
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/v1/datasets/a%20b',
      expect.any(Object)
    );

    fetchMock.mockReturnValueOnce(response({ success: true, data: [] }));
    await fetchRuns({ limit: 25, datasetId: 'sample-small', algorithm: 'MILP' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/v1/runs?limit=25&dataset_id=sample-small&algorithm=MILP',
      expect.any(Object)
    );

    fetchMock.mockReturnValueOnce(response({ success: true, data: [] }));
    await fetchRuns();
    expect(fetchMock).toHaveBeenLastCalledWith('/api/v1/runs?limit=100', expect.any(Object));

    fetchMock.mockReturnValueOnce(response({ success: true, data: { run_id: 'r1' } }));
    await fetchRunDetail('r1');
    expect(fetchMock).toHaveBeenLastCalledWith('/api/v1/runs/r1', expect.any(Object));
  });

  it('posts allocation, simulation and benchmark payloads', async () => {
    fetchMock.mockReturnValue(response({ success: true, data: { status: 'OPTIMAL' } }));

    await runSingleAllocation('sample-small', 'MILP', 12);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/v1/allocations/run',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          dataset_id: 'sample-small',
          algorithm: 'MILP',
          parameters: { time_limit_seconds: 12 },
        }),
      })
    );

    await runCompareAllocation('sample-small', 30);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/v1/allocations/compare',
      expect.objectContaining({ method: 'POST' })
    );

    await runSimulation({
      dataset_id: 'sample-small',
      capacity_overrides: { 'WH-01': 1 },
      disabled_warehouses: ['WH-02'],
      time_limit_seconds: 10,
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/v1/allocations/simulate',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          dataset_id: 'sample-small',
          capacity_overrides: { 'WH-01': 1 },
          disabled_warehouses: ['WH-02'],
          time_limit_seconds: 10,
        }),
      })
    );

    await runAllBenchmarks();
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/v1/benchmarks/run-all',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('surfaces structured API errors and HTTP fallbacks', async () => {
    fetchMock.mockReturnValueOnce(
      response(
        { success: false, error: { code: 'INFEASIBLE', message: 'No allocation' } },
        false,
        422
      )
    );
    await expect(fetchDatasets()).rejects.toMatchObject({
      message: 'No allocation',
      code: 'INFEASIBLE',
      status: 422,
    });

    fetchMock.mockReturnValueOnce(response(null, false, 500));
    await expect(fetchDatasets()).rejects.toMatchObject({
      message: 'Lỗi kết nối API (HTTP 500)',
      code: 'API_ERROR',
      status: 500,
    });

    fetchMock.mockReturnValueOnce(
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.reject(new Error('bad json')),
      })
    );
    await expect(fetchDatasets()).resolves.toBeNull();
  });
});
