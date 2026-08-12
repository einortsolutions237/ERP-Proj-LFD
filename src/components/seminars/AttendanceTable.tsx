import type { SeminarAttendanceRow } from '@/lib/clinical/getSeminarAttendance'

export interface AttendanceTableProps {
  rows: SeminarAttendanceRow[]
  emptyMessage: string
}

export default function AttendanceTable({ rows, emptyMessage }: AttendanceTableProps) {
  if (rows.length === 0) {
    return <p className="text-sm text-slate">{emptyMessage}</p>
  }

  return (
    <>
      <div className="space-y-3 md:hidden">
        {rows.map((row) => (
          <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink" title={row.customerName}>
                  {row.customerName}
                </p>
                <p className="truncate text-xs text-slate">{new Date(row.recordedAt).toLocaleString()}</p>
              </div>
            </div>
            <p className="text-xs text-slate">
              Method: <span className="text-ink">{row.method}</span>
            </p>
            <p className="text-xs text-slate">
              Recorded by: <span className="text-ink">{row.recordedByName}</span>
            </p>
          </div>
        ))}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-mist/40">
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">Date</th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">Customer</th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">Method</th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">Recorded by</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-mist">
            {rows.map((row) => (
              <tr key={row.id} className="transition-colors duration-200 hover:bg-mist/40">
                <td className="px-3 py-2 text-ink">{new Date(row.recordedAt).toLocaleString()}</td>
                <td className="px-3 py-2 text-ink">{row.customerName}</td>
                <td className="px-3 py-2 text-ink">{row.method}</td>
                <td className="px-3 py-2 text-ink">{row.recordedByName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
