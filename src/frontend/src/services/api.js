const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

async function requestJson(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || (payload && payload.success === false)) {
    const msg =
      payload?.error?.message ||
      payload?.detail?.message ||
      `HTTP ${res.status}`;
    const code = payload?.error?.code || 'API_ERROR';
    const err = new Error(msg);
    err.code = code;
    err.status = res.status;
    throw err;
  }
  return payload?.data ?? payload;
}

export function fetchHealth() {
  return requestJson('/health');
}

export function fetchDatasets() {
  return requestJson('/datasets');
}

export function fetchDatasetDetail(datasetId) {
  return requestJson(`/datasets/${encodeURIComponent(datasetId)}`);
}

export function runCompareAllocation(datasetId, timeLimitSeconds = 30) {
  return requestJson('/allocations/compare', {
    method: 'POST',
    body: JSON.stringify({
      dataset_id: datasetId,
      parameters: { time_limit_seconds: timeLimitSeconds },
    }),
  });
}

export function fetchRuns(limit = 50) {
  return requestJson(`/runs?limit=${encodeURIComponent(limit)}`);
}

export function fetchRunDetail(runId) {
  return requestJson(`/runs/${encodeURIComponent(runId)}`);
}

export function runSingleAllocation(datasetId, algorithm, timeLimitSeconds = 30) {
  return requestJson('/allocations/run', {
    method: 'POST',
    body: JSON.stringify({
      dataset_id: datasetId,
      algorithm,
      parameters: { time_limit_seconds: timeLimitSeconds },
    }),
  });
}
