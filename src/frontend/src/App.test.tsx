import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type { CompareResponse, DatasetDetail, DatasetSummary, RunPayload } from './types';

const basePreview = (orders: number, capacity: number) => ({
  total_orders: orders,
  total_warehouses: 1,
  total_skus: 1,
  total_capacity: capacity,
  capacity_balance: capacity - orders,
  capacity_shortage: Math.max(0, orders - capacity),
  sku_balance: [
    {
      sku_id: 'SKU-A',
      name: 'SKU A',
      total_stock: 100,
      total_demand: orders,
      balance: 100 - orders,
      shortage: 0,
      warehouses_with_stock: 1,
    },
  ],
  orders_without_eligible_warehouse: [],
  global_causes: [],
  order_diagnostics: [
    {
      order_id: 'ORD-001',
      sku_count: 1,
      total_units: 1,
      route_warehouses: ['WH-01'],
      eligible_warehouses: ['WH-01'],
      eligible_count: 1,
      warehouse_evaluations: [],
    },
  ],
});

const syntheticDetail: DatasetDetail = {
  schema_version: '1.0',
  dataset_id: 'sample-medium',
  name: 'Medium Feasible Benchmark',
  description: 'Synthetic benchmark',
  policy: 'A',
  metadata: { generator: 'scripts/generate_dataset.py', seed: 20261111 },
  skus: [{ sku_id: 'SKU-A', name: 'SKU A' }],
  warehouses: [
    {
      warehouse_id: 'WH-01',
      name: 'Warehouse 1',
      capacity_orders: 2,
      inventory: { 'SKU-A': 100 },
    },
  ],
  orders: [
    { order_id: 'ORD-001', items: { 'SKU-A': 1 }, shipping_costs: { 'WH-01': 5 } },
  ],
  dataset_kind: 'BENCHMARK',
  is_synthetic: true,
  constraint_preview: basePreview(1, 2),
};

const realDetail: DatasetDetail = {
  ...syntheticDetail,
  dataset_id: 'real_olist_derived',
  name: 'Olist derived scenario',
  description: 'Derived from Olist',
  metadata: {
    source: 'Brazilian E-Commerce Public Dataset by Olist',
    source_url: 'https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce',
    source_license: 'CC BY-NC-SA 4.0',
    is_synthetic: false,
    is_derived: true,
    scenario_type: 'derived_data',
    currency: 'BRL',
  },
  dataset_kind: 'REAL_WORLD',
  is_synthetic: false,
  constraint_preview: basePreview(1, 2),
};

const datasetList: DatasetSummary[] = [
  {
    dataset_id: 'sample-medium',
    name: 'Medium Feasible Benchmark',
    description: 'Synthetic benchmark',
    policy: 'A',
    schema_version: '1.0',
    num_warehouses: 1,
    num_orders: 1,
    num_skus: 1,
    total_capacity: 2,
    dataset_kind: 'BENCHMARK',
    is_synthetic: true,
    seed: 20261111,
    generator: 'scripts/generate_dataset.py',
    source: 'Synthetic repository fixture',
    source_license: 'MIT License',
    currency: 'VND',
  },
  {
    dataset_id: 'real_olist_derived',
    name: 'Olist derived scenario',
    description: 'Derived from Olist',
    policy: 'A',
    schema_version: '1.0',
    num_warehouses: 1,
    num_orders: 1,
    num_skus: 1,
    total_capacity: 2,
    dataset_kind: 'REAL_WORLD',
    is_synthetic: false,
    seed: null,
    generator: null,
    source: 'Brazilian E-Commerce Public Dataset by Olist',
    source_license: 'CC BY-NC-SA 4.0',
    is_derived: true,
    scenario_type: 'derived_data',
    currency: 'BRL',
  },
];

function branch(algorithm: 'BASELINE' | 'MILP', status: string, cost: number, runId: string): RunPayload {
  const orders = 20;
  const assigned = status === 'OPTIMAL' || status === 'FEASIBLE' ? orders : 0;
  return {
    run_id: runId,
    dataset_id: 'sample-medium',
    policy: 'A',
    algorithm,
    status: status as RunPayload['status'],
    termination_reason: status === 'OPTIMAL' ? 'OPTIMALITY_PROVEN' : 'HEURISTIC_COMPLETE',
    summary: {
      total_orders: orders,
      assigned_orders: assigned,
      unassigned_orders: orders - assigned,
      shipping_cost: assigned ? cost : null,
      objective_value: assigned ? cost : null,
      solve_time_seconds: 0.01,
    },
    warehouse_utilization: [
      {
        warehouse_id: 'WH-01',
        used_capacity_orders: assigned ? 1 : 0,
        capacity_orders: 2,
        utilization_pct: assigned ? 50 : 0,
      },
    ],
    allocations: assigned
      ? [{ order_id: 'ORD-001', warehouse_id: 'WH-01', shipping_cost: cost }]
      : [],
    diagnostics: { remaining_stock: null },
    created_at: '2026-12-22T00:00:00Z',
  };
}

const compareResponse: CompareResponse = {
  dataset_id: 'sample-medium',
  policy: 'A',
  baseline: {
    ...branch('BASELINE', 'FEASIBLE', 1500, 'run-base'),
    assigned_orders: 20,
    unassigned_orders: 0,
    shipping_cost: 1500,
    solve_time_seconds: 0.01,
  },
  milp: {
    ...branch('MILP', 'OPTIMAL', 1234.5, 'run-milp'),
    assigned_orders: 20,
    unassigned_orders: 0,
    shipping_cost: 1234.5,
    solve_time_seconds: 0.02,
  },
  comparison: {
    cost_savings_absolute: 265.5,
    cost_savings_pct: 17.7,
    winner: 'MILP',
  },
};

const fetchMock = vi.fn();

function jsonResponse(data: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve({ success: ok, data }),
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/v1/health') {
      return jsonResponse({ status: 'UP', policy: 'A', datasets_count: 2, runs_count: 0 });
    }
    if (url === '/api/v1/datasets') return jsonResponse(datasetList);
    if (url.startsWith('/api/v1/datasets/')) {
      const id = decodeURIComponent(url.slice('/api/v1/datasets/'.length));
      return jsonResponse(id === 'real_olist_derived' ? realDetail : syntheticDetail);
    }
    if (url.startsWith('/api/v1/runs')) return jsonResponse([]);
    if (url === '/api/v1/allocations/compare' && init?.method === 'POST') {
      return jsonResponse(compareResponse);
    }
    if (url === '/api/v1/allocations/run' && init?.method === 'POST') {
      return jsonResponse(compareResponse.milp);
    }
    if (url === '/api/v1/allocations/simulate') {
      return jsonResponse({
        dataset_id: 'sample-medium',
        original_milp: compareResponse.milp,
        simulated_milp: compareResponse.milp,
        simulated_baseline: compareResponse.baseline,
        original_total_capacity: 2,
        simulated_total_capacity: 1,
        delta_cost: 0,
        delta_pct: 0,
        rerouted_orders: [],
        status_changed: false,
      });
    }
    if (url === '/api/v1/benchmarks/run-all') {
      return jsonResponse({ total_datasets: 2, executed_runs: 4, rows: [] });
    }
    return jsonResponse(null, false, 404);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LogiMind App integration', () => {
  it('renders dashboard, provenance, switches to real-world dataset and runs compare', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() =>
      expect(screen.getByTestId('dataset-provenance')).toHaveTextContent(
        'Synthetic repository fixture'
      )
    );
    expect(screen.getByRole('heading', { name: 'Tổng quan vận hành' })).toBeInTheDocument();
    expect(screen.getByTestId('dataset-provenance')).toHaveTextContent('MIT License');

    await user.click(screen.getByRole('button', { name: 'Chọn bộ dữ liệu (dataset)' }));
    await user.click(screen.getByRole('option', { name: /real_olist_derived/ }));
    await waitFor(() =>
      expect(screen.getByTestId('dataset-provenance')).toHaveTextContent(
        'Brazilian E-Commerce Public Dataset by Olist'
      )
    );
    expect(screen.getByTestId('dataset-provenance')).toHaveTextContent('CC BY-NC-SA 4.0');
    expect(screen.getByTestId('dataset-provenance')).toHaveTextContent('Real-world-derived');

    await user.click(screen.getAllByRole('button', { name: 'Tối ưu phân bổ' })[0]);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Chạy tối ưu' })).toBeInTheDocument()
    );
    await user.click(screen.getByRole('button', { name: 'Chạy tối ưu' }));

    await waitFor(() =>
      expect(screen.getAllByText('1.234,50 R$').length).toBeGreaterThan(0)
    );
    expect(screen.getByText('Tối ưu (Optimal)')).toBeInTheDocument();
  });

  it('retries initial data load after a backend failure and recovers', async () => {
    const user = userEvent.setup();
    let healthCalls = 0;
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/v1/health') {
        healthCalls += 1;
        if (healthCalls === 1) return jsonResponse(null, false, 500);
        return jsonResponse({ status: 'UP', policy: 'A', datasets_count: 2, runs_count: 0 });
      }
      if (url === '/api/v1/datasets') return jsonResponse(datasetList);
      if (url.startsWith('/api/v1/datasets/')) return jsonResponse(syntheticDetail);
      if (url.startsWith('/api/v1/runs')) return jsonResponse([]);
      return jsonResponse(null, false, 404);
    });

    render(<App />);
    expect(await screen.findByText('Lỗi tải dữ liệu')).toBeInTheDocument();
    expect(healthCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() =>
      expect(screen.getByTestId('dataset-provenance')).toHaveTextContent(
        'Synthetic repository fixture'
      )
    );
    expect(healthCalls).toBe(2);
  });

  it('navigates to history and reports pages with empty state', async () => {
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() =>
      expect(screen.getByTestId('dataset-provenance')).toHaveTextContent('MIT License')
    );

    await user.click(screen.getAllByRole('button', { name: 'Lịch sử' })[0]);
    expect(await screen.findByRole('heading', { name: 'Lịch sử thí nghiệm' })).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Báo cáo' })[0]);
    expect(await screen.findByRole('heading', { name: 'Báo cáo', level: 1 })).toBeInTheDocument();
  });
});
