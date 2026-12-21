import type {
  Algorithm,
  BenchmarkSuiteResponse,
  CompareResponse,
  DatasetDetail,
  DatasetSummary,
  HealthInfo,
  RunListItem,
  RunPayload,
  SimulationResponse,
} from './types';

const API_BASE = '/api/v1';

async function requestJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || (payload && payload.success === false)) {
    const msg = payload?.error?.message || `Lỗi kết nối API (HTTP ${res.status})`;
    const err = new Error(msg) as Error & { code?: string; status?: number };
    err.code = payload?.error?.code || 'API_ERROR';
    err.status = res.status;
    throw err;
  }
  return (payload?.data ?? payload) as T;
}

export function fetchHealth(): Promise<HealthInfo> {
  return requestJson<HealthInfo>('/health');
}

export function fetchDatasets(): Promise<DatasetSummary[]> {
  return requestJson<DatasetSummary[]>('/datasets');
}

export function fetchDatasetDetail(datasetId: string): Promise<DatasetDetail> {
  return requestJson<DatasetDetail>(`/datasets/${encodeURIComponent(datasetId)}`);
}

export function fetchRuns(options: {
  limit?: number;
  datasetId?: string;
  algorithm?: string;
} = {}): Promise<RunListItem[]> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? 100));
  if (options.datasetId) params.set('dataset_id', options.datasetId);
  if (options.algorithm) params.set('algorithm', options.algorithm);
  return requestJson<RunListItem[]>(`/runs?${params.toString()}`);
}

export function fetchRunDetail(runId: string): Promise<RunPayload> {
  return requestJson<RunPayload>(`/runs/${encodeURIComponent(runId)}`);
}

export function runSingleAllocation(
  datasetId: string,
  algorithm: Algorithm,
  timeLimitSeconds = 30
): Promise<RunPayload> {
  return requestJson<RunPayload>('/allocations/run', {
    method: 'POST',
    body: JSON.stringify({
      dataset_id: datasetId,
      algorithm,
      parameters: { time_limit_seconds: timeLimitSeconds },
    }),
  });
}

export function runCompareAllocation(
  datasetId: string,
  timeLimitSeconds = 30
): Promise<CompareResponse> {
  return requestJson<CompareResponse>('/allocations/compare', {
    method: 'POST',
    body: JSON.stringify({
      dataset_id: datasetId,
      parameters: { time_limit_seconds: timeLimitSeconds },
    }),
  });
}

export function runSimulation(payload: {
  dataset_id: string;
  capacity_overrides: Record<string, number>;
  disabled_warehouses: string[];
  time_limit_seconds?: number;
}): Promise<SimulationResponse> {
  return requestJson<SimulationResponse>('/allocations/simulate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function runAllBenchmarks(): Promise<BenchmarkSuiteResponse> {
  return requestJson<BenchmarkSuiteResponse>('/benchmarks/run-all', {
    method: 'POST',
  });
}
