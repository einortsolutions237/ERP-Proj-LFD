import type { LowStockSummary } from '@/lib/dashboard/lowStockSummary'
import StatSummary from '@/components/ui/StatSummary'
import { TwoLineCell } from '@/components/ui/DataTable'

export default function LowStockWidget({ summary }: { summary: LowStockSummary }) {
  return (
    <div className="space-y-3">
      {summary.totalCount === 0 ? (
        <p className="text-sm text-slate">No products are currently low on stock.</p>
      ) : (
        <>
          <StatSummary count={summary.totalCount} tone="danger" label="Low stock" />
          <ul className="divide-y divide-mist">
            {summary.rows.map((row) => {
              // reorderThreshold is always > 0 for a real low-stock row (see
              // isLowStock's own `quantity <= reorderThreshold` contract) —
              // clamp defensively so a future 0-threshold edge case can't
              // divide by zero and render a NaN-width bar.
              const percent = row.reorderThreshold > 0
                ? Math.min(100, Math.round((row.quantity / row.reorderThreshold) * 100))
                : 0
              return (
                <li key={`${row.branchId}_${row.productId}`} className="space-y-1.5 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <TwoLineCell primary={row.productName} secondary={row.branchName} />
                    <span className="shrink-0 font-mono text-sm text-danger">
                      {row.quantity} / {row.reorderThreshold}
                    </span>
                  </div>
                  {/* Meter (dataviz skill): fill carries severity (danger — every
                      row here is already at-or-under threshold by definition),
                      unfilled track is a lighter step of the SAME ramp
                      (bg-danger/10, this codebase's established tint — see
                      Badge/Alert/StatSummary/AppointmentsTable/LabSection) so
                      state reads across the whole bar, not just the filled part. */}
                  <div
                    role="progressbar"
                    aria-label={`${row.productName} stock level`}
                    aria-valuenow={row.quantity}
                    aria-valuemin={0}
                    aria-valuemax={row.reorderThreshold}
                    className="h-1.5 w-full overflow-hidden rounded-full bg-danger/10"
                  >
                    <div className="h-full rounded-full bg-danger" style={{ width: `${percent}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
