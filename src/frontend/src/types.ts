export type Algorithm = 'BASELINE' | 'MILP';
export type RunStatus = 'OPTIMAL' | 'FEASIBLE' | 'INFEASIBLE' | 'NO_SOLUTION_FOUND' | 'ERROR';
export type DatasetKind = 'BENCHMARK' | 'EDGE_CASE' | 'INFEASIBLE' | 'REAL_WORLD';

export type NavPage =
  | 'dashboard'
  | 'warehouses'
  | 'orders'
  | 'optimization'
  | 'reports'
  | 'history';

export interface SkuDef {
  sku_id: string;
  name: string;
}

export interface WarehouseDef {
  warehouse_id: string;
  name: string;
  capacity_orders: number;
  inventory: Record<string, number>;
}

export interface OrderDef {
  order_id: string;
  items: Record<string, number>;
  shipping_costs: Record<string, number>;
}

export interface DatasetSummary {
  dataset_id: string;
  name: string;
  description: string;
  policy: string;
  schema_version: string;
  num_warehouses: number;
  num_orders: number;
  num_skus: number;
  total_capacity: number;
  dataset_kind: DatasetKind;
  is_synthetic: boolean;
  seed: number | null;
  generator: string | null;
  source?: string | null;
  source_license?: string | null;
  is_derived?: boolean | null;
  scenario_type?: string | null;
  currency?: string | null;
}

export interface BlockerDetail {
  type:
    | 'NO_ROUTE'
    | 'ZERO_CAPACITY'
    | 'INSUFFICIENT_STOCK'
    | 'RUNTIME_CAPACITY_EXHAUSTED'
    | 'RUNTIME_STOCK_EXHAUSTED';
  sku_id?: string;
  required?: number;
  available?: number;
  message: string;
}

export interface WarehouseEvaluation {
  warehouse_id: string;
  warehouse_name: string;
  has_route: boolean;
  shipping_cost: number | null;
  capacity_orders: number;
  eligible: boolean;
  blockers: BlockerDetail[];
}

export interface OrderDiagnostic {
  order_id: string;
  sku_count: number;
  total_units: number;
  route_warehouses: string[];
  eligible_warehouses: string[];
  eligible_count: number;
  warehouse_evaluations: WarehouseEvaluation[];
}

export interface SkuBalanceItem {
  sku_id: string;
  name: string;
  total_stock: number;
  total_demand: number;
  balance: number;
  shortage: number;
  warehouses_with_stock: number;
}

export interface GlobalCause {
  code:
    | 'GLOBAL_CAPACITY_SHORTAGE'
    | 'GLOBAL_SKU_SHORTAGE'
    | 'NO_ELIGIBLE_WAREHOUSE_FOR_ORDER'
    | 'COMBINATORIAL_INFEASIBILITY';
  title: string;
  detail: string;
  affected_ids: string[];
}

export interface ConstraintReport {
  total_orders: number;
  total_warehouses: number;
  total_skus: number;
  total_capacity: number;
  capacity_balance: number;
  capacity_shortage: number;
  sku_balance: SkuBalanceItem[];
  orders_without_eligible_warehouse: string[];
  global_causes: GlobalCause[];
  order_diagnostics: OrderDiagnostic[];
}

export interface DatasetDetail {
  schema_version: string;
  dataset_id: string;
  name: string;
  description: string;
  policy: string;
  metadata?: {
    generator?: string;
    seed?: number;
    source?: string;
    source_url?: string;
    source_license?: string;
    downloaded_at?: string;
    data_period?: string;
    is_synthetic?: boolean;
    is_derived?: boolean;
    scenario_type?: string;
    currency?: string;
    transformation_version?: string;
    inventory_snapshot_at?: string | null;
    assumptions?: string[];
    limitations?: string[];
    field_provenance?: Record<string, string[]>;
    subset_rule?: string;
  };
  skus: SkuDef[];
  warehouses: WarehouseDef[];
  orders: OrderDef[];
  dataset_kind: DatasetKind;
  is_synthetic: boolean;
  constraint_preview: ConstraintReport;
}

export interface AllocationItem {
  order_id: string;
  warehouse_id: string;
  shipping_cost: number;
}

export interface WarehouseUtilizationItem {
  warehouse_id: string;
  used_capacity_orders: number;
  capacity_orders: number;
  utilization_pct: number | null;
}

export interface RunSummary {
  total_orders: number;
  assigned_orders: number;
  unassigned_orders: number;
  shipping_cost: number | null;
  objective_value: number | null;
  solve_time_seconds: number;
}

export interface RunDiagnostics {
  remaining_stock: Record<string, Record<string, number>> | null;
  mip_gap?: number | null;
  best_bound?: number | null;
  solver_message?: string;
  solver_engine?: string;
  failed_order_id?: string;
  temporary_assignments?: Record<string, string>;
  failed_order_evaluations?: WarehouseEvaluation[];
  constraint_report?: ConstraintReport;
  errors?: string[];
  message?: string;
}

export interface RunPayload {
  run_id: string;
  dataset_id: string | null;
  policy: string;
  algorithm: Algorithm;
  status: RunStatus;
  termination_reason: string;
  summary: RunSummary;
  warehouse_utilization: WarehouseUtilizationItem[];
  allocations: AllocationItem[];
  diagnostics: RunDiagnostics;
  created_at?: string;
  parameters?: Record<string, unknown>;
}

export interface RunListItem {
  run_id: string;
  dataset_id: string | null;
  policy: string;
  algorithm: Algorithm;
  status: RunStatus;
  termination_reason: string;
  parameters: Record<string, unknown>;
  summary: RunSummary;
  shipping_cost: number | null;
  assigned_orders: number;
  unassigned_orders: number;
  total_orders: number;
  warehouses_used: number;
  solve_time_seconds: number;
  created_at: string;
}

export interface CompareBranch {
  run_id: string;
  status: RunStatus;
  termination_reason: string;
  shipping_cost: number | null;
  assigned_orders: number;
  unassigned_orders: number;
  solve_time_seconds: number;
  summary: RunSummary;
  allocations: AllocationItem[];
  warehouse_utilization: WarehouseUtilizationItem[];
  diagnostics: RunDiagnostics;
  created_at?: string;
}

export interface CompareResponse {
  dataset_id: string;
  policy: string;
  baseline: CompareBranch | null;
  milp: CompareBranch | null;
  comparison: {
    cost_savings_absolute: number | null;
    cost_savings_pct: number | null;
    winner: 'MILP' | 'BASELINE' | 'TIE' | 'NONE';
  };
}

export interface HealthInfo {
  status: string;
  policy: string;
  database: string;
  solver_engine: string;
  datasets_count: number;
  runs_count: number;
}

export interface ReroutedOrder {
  order_id: string;
  original_warehouse: string;
  simulated_warehouse: string;
  original_cost: number;
  simulated_cost: number;
  delta_cost: number;
}

export interface SimulationResponse {
  dataset_id: string;
  original_milp: RunPayload;
  simulated_milp: RunPayload;
  simulated_baseline: RunPayload;
  original_total_capacity: number;
  simulated_total_capacity: number;
  delta_cost: number | null;
  delta_pct: number | null;
  rerouted_orders: ReroutedOrder[];
  status_changed: boolean;
}

export interface BenchmarkRow {
  dataset_id: string;
  name: string;
  dataset_kind: DatasetKind;
  num_orders: number;
  num_warehouses: number;
  num_skus: number;
  total_capacity: number;
  baseline_status: RunStatus;
  baseline_cost: number | null;
  baseline_time_seconds: number;
  milp_status: RunStatus;
  milp_cost: number | null;
  milp_time_seconds: number;
  savings_abs: number | null;
  savings_pct: number | null;
  winner: 'MILP' | 'BASELINE' | 'TIE' | 'NONE';
}

export interface BenchmarkSuiteResponse {
  total_datasets: number;
  executed_runs: number;
  rows: BenchmarkRow[];
}
