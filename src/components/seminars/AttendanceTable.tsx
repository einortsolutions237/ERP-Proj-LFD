import type { SeminarAttendanceRow } from '@/lib/clinical/getSeminarAttendance'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
} from '@/components/ui/DataTable'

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
        <DataTable>
          <DataTableHead>
              <DataTableHeadCell>Date</DataTableHeadCell>
              <DataTableHeadCell>Customer</DataTableHeadCell>
              <DataTableHeadCell>Method</DataTableHeadCell>
              <DataTableHeadCell>Recorded by</DataTableHeadCell>
          </DataTableHead>
          <DataTableBody>
            {rows.map((row) => (
              <DataTableRow key={row.id}>
                <DataTableCell>{new Date(row.recordedAt).toLocaleString()}</DataTableCell>
                <DataTableCell>{row.customerName}</DataTableCell>
                <DataTableCell>{row.method}</DataTableCell>
                <DataTableCell>{row.recordedByName}</DataTableCell>
              </DataTableRow>
            ))}
          </DataTableBody>
        </DataTable>
      </div>
    </>
  )
}
