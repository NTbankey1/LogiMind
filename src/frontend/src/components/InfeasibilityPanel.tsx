import React from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { ConstraintReport, RunDiagnostics, RunStatus } from '../types';
import { getTerminationLabel } from '../utils/format';

export function InfeasibilityPanel({
  status,
  terminationReason,
  algorithm,
  diagnostics,
  report,
  onInspectOrder,
}: {
  status: RunStatus;
  terminationReason: string;
  algorithm: 'BASELINE' | 'MILP';
  diagnostics: RunDiagnostics;
  report?: ConstraintReport;
  onInspectOrder?: (orderId: string) => void;
}) {
  const isFailure = status === 'INFEASIBLE' || status === 'NO_SOLUTION_FOUND' || status === 'ERROR';
  const failedOrderId = diagnostics.failed_order_id;
  const failedOrderEvals = diagnostics.failed_order_evaluations;
  const globalCauses = report?.global_causes ?? [];
  const skuShortages = report?.sku_balance.filter((s) => s.shortage > 0) ?? [];
  const noEligibleOrders = report?.orders_without_eligible_warehouse ?? [];

  if (!isFailure) return null;

  const isGlobalInfeasible = status === 'INFEASIBLE';
  const isTimeLimit = terminationReason === 'TIME_LIMIT';

  return (
    <section
      className={`rounded-xl border p-5 ${
        isGlobalInfeasible
          ? 'border-red-200 bg-red-50/50'
          : status === 'ERROR'
          ? 'border-red-200 bg-red-50/50'
          : 'border-amber-200 bg-amber-50/50'
      }`}
    >
      <div className="flex flex-wrap items-start gap-3">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            isGlobalInfeasible || status === 'ERROR'
              ? 'bg-red-100 text-red-700'
              : 'bg-amber-100 text-amber-700'
          }`}
        >
          {isGlobalInfeasible || status === 'ERROR' ? (
            <XCircle className="h-5 w-5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className={isGlobalInfeasible || status === 'ERROR' ? 'text-red-800' : 'text-amber-800'}>
              {algorithm} · {status}
            </span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="text-slate-600">{getTerminationLabel(terminationReason)}</span>
          </div>
          <h3 className="mt-1 text-base font-semibold text-slate-900">
            {isGlobalInfeasible
              ? 'Phân tích nguyên nhân vô nghiệm (Policy A)'
              : isTimeLimit
              ? 'Solver chạm giới hạn thời gian trước khi tìm thấy lời giải khả thi'
              : status === 'ERROR'
              ? 'Không thể thực thi tối ưu do lỗi đầu vào hoặc bộ giải'
              : `Greedy Baseline không hoàn tất phân bổ${failedOrderId ? ` tại đơn ${failedOrderId}` : ''}`}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-700">
            {isGlobalInfeasible
              ? 'Các kết luận dưới đây được tính trực tiếp từ dữ liệu đầu vào và kết quả bộ giải HiGHS MILP — không suy đoán nguyên nhân ngoài bằng chứng ràng buộc.'
              : algorithm === 'BASELINE'
              ? 'Greedy chỉ gán tuần tự theo mã đơn và không quay lui (backtrack). Thất bại của Baseline KHÔNG đồng nghĩa bài toán vô nghiệm — hãy kiểm tra kết quả MILP để xác nhận tính khả thi toàn cục.'
              : diagnostics.message || diagnostics.solver_message || 'Kiểm tra lại dữ liệu đầu vào và tham số bộ giải.'}
          </p>
        </div>
      </div>

      {/* Global capacity & SKU balance metrics */}
      {report && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
            <div className="text-xs text-slate-500">Tổng đơn / Tổng năng lực kho</div>
            <div className="mt-1 flex items-baseline gap-2 font-mono text-base font-semibold tabular-nums">
              <span className={report.capacity_shortage > 0 ? 'text-red-700' : 'text-slate-900'}>
                {report.total_orders} / {report.total_capacity}
              </span>
              {report.capacity_shortage > 0 ? (
                <span className="text-xs font-medium text-red-700">
                  (thiếu {report.capacity_shortage} slot)
                </span>
              ) : (
                <span className="text-xs font-medium text-emerald-700">
                  (dư {report.capacity_balance} slot)
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
            <div className="text-xs text-slate-500">SKU thiếu hụt toàn mạng lưới</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums">
              <span className={skuShortages.length > 0 ? 'text-red-700' : 'text-slate-900'}>
                {skuShortages.length} / {report.total_skus}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
            <div className="text-xs text-slate-500">Đơn không có kho đủ điều kiện</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums">
              <span className={noEligibleOrders.length > 0 ? 'text-red-700' : 'text-slate-900'}>
                {noEligibleOrders.length} / {report.total_orders}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Proven global causes */}
      {globalCauses.length > 0 && (
        <div className="mt-4 space-y-2">
          <div className="text-xs font-semibold text-slate-800">Ràng buộc toàn cục bị vi phạm:</div>
          {globalCauses.map((cause, idx) => (
            <div
              key={`${cause.code}-${idx}`}
              className="flex items-start gap-2.5 rounded-lg border border-red-200/80 bg-white px-3.5 py-2.5 text-xs"
            >
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <div className="min-w-0">
                <span className="font-semibold text-slate-900">{cause.title}</span>
                <p className="mt-0.5 text-slate-600 leading-relaxed">{cause.detail}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Baseline failure exact warehouse evaluations */}
      {algorithm === 'BASELINE' && failedOrderId && failedOrderEvals && failedOrderEvals.length > 0 && (
        <div className="mt-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900">
              Trạng thái các kho tại thời điểm Baseline dừng ở đơn{' '}
              <span className="font-mono text-amber-900">{failedOrderId}</span>:
            </div>
            {onInspectOrder && (
              <button
                type="button"
                onClick={() => onInspectOrder(failedOrderId)}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                Xem chi tiết đơn {failedOrderId}
              </button>
            )}
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Kho</th>
                  <th className="px-3 py-2 font-medium">Tuyến</th>
                  <th className="px-3 py-2 font-medium">Trạng thái</th>
                  <th className="px-3 py-2 font-medium">Lý do bị chặn (thực tế tại bước chạy)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {failedOrderEvals.map((ev) => (
                  <tr key={ev.warehouse_id}>
                    <td className="whitespace-nowrap px-3 py-2 font-mono font-medium text-slate-900">
                      {ev.warehouse_id}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                      {ev.has_route ? 'Có tuyến' : 'Không có tuyến'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {ev.eligible ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Phù hợp
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Bị loại
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {ev.blockers.map((b) => b.message).join(' · ') || 'Đủ điều kiện'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {diagnostics.temporary_assignments && (
            <p className="flex items-center gap-1.5 text-xs text-slate-600">
              <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              Trước khi bị tắc, Baseline đã gán tạm{' '}
              <strong className="font-mono text-slate-900">
                {Object.keys(diagnostics.temporary_assignments).length}
              </strong>{' '}
              đơn (các gán tạm này không tạo thành lời giải hợp lệ theo Policy A).
            </p>
          )}
        </div>
      )}

      {/* Orders with zero eligible warehouses */}
      {noEligibleOrders.length > 0 && report && (
        <div className="mt-4 space-y-2">
          <div className="text-xs font-semibold text-slate-800">
            Các đơn không có kho đủ điều kiện ngay từ dữ liệu gốc:
          </div>
          <div className="space-y-2">
            {noEligibleOrders.map((oid) => {
              const diag = report.order_diagnostics.find((o) => o.order_id === oid);
              if (!diag) return null;
              return (
                <div key={oid} className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900">{oid}</span>
                    {onInspectOrder && (
                      <button
                        type="button"
                        onClick={() => onInspectOrder(oid)}
                        className="font-medium text-blue-700 hover:underline"
                      >
                        Mở chẩn đoán chi tiết
                      </button>
                    )}
                  </div>
                  <ul className="mt-2 space-y-1 text-slate-600">
                    {diag.warehouse_evaluations.map((ev) => (
                      <li key={ev.warehouse_id}>
                        <span className="font-mono font-medium text-slate-800">{ev.warehouse_id}:</span>{' '}
                        {ev.blockers.map((b) => b.message).join('; ')}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Validation errors */}
      {diagnostics.errors && diagnostics.errors.length > 0 && (
        <div className="mt-4 rounded-lg border border-red-200 bg-white p-3 text-xs text-red-800">
          <div className="font-semibold">Lỗi kiểm định dữ liệu:</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {diagnostics.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
