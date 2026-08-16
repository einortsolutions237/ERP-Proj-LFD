'use client'
import type { AuditLogEntry } from '@/lib/types/audit'
import EmptyState from '@/components/ui/EmptyState'
import { ScrollText } from 'lucide-react'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
} from '@/components/ui/DataTable'

// Server Components can't pass Firestore Timestamp instances to Client
// Components (Next.js only serializes plain objects across that boundary),
// so the list page converts createdAt to ISO string before handing
// rows to this table.
export type AuditLogRow = Omit<AuditLogEntry, 'createdAt'> & {
  createdAt: string
}

export default function AuditLogTable({ logs }: { logs: AuditLogRow[] }) {
  if (logs.length === 0) {
    return <EmptyState icon={ScrollText} title="No audit log entries yet" />
  }

  return (
    <>
      <div className="space-y-3 md:hidden">
        {logs.map((row) => (
          <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink" title={row.action}>
                  {row.action}
                </p>
                <p className="truncate text-xs text-slate" title={row.actorEmail ?? undefined}>
                  {row.actorEmail ?? '—'}
                </p>
              </div>
              <span className="shrink-0 text-xs text-slate">{new Date(row.createdAt).toLocaleString()}</span>
            </div>
            <p className="truncate text-xs text-slate">
              Target: <span className="font-mono text-ink">{row.targetUid ?? '—'}</span>
            </p>
            <p className="truncate text-xs text-slate">
              Branch: <span className="text-ink">{row.branchId ?? '—'}</span>
            </p>
            <p className="break-all border-t border-mist pt-2 font-mono text-xs text-ink">
              {row.details ? JSON.stringify(row.details) : '—'}
            </p>
          </div>
        ))}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
        <DataTable>
            <DataTableHead>
                <DataTableHeadCell>Timestamp</DataTableHeadCell>
                <DataTableHeadCell>Action</DataTableHeadCell>
                <DataTableHeadCell>Actor Email</DataTableHeadCell>
                <DataTableHeadCell>Target UID</DataTableHeadCell>
                <DataTableHeadCell>Branch</DataTableHeadCell>
                <DataTableHeadCell>Details</DataTableHeadCell>
            </DataTableHead>
            <DataTableBody>
              {logs.map((row) => (
                <DataTableRow key={row.id}>
                  <DataTableCell>{new Date(row.createdAt).toLocaleString()}</DataTableCell>
                  <DataTableCell>{row.action}</DataTableCell>
                  <DataTableCell>{row.actorEmail ?? '—'}</DataTableCell>
                  <DataTableCell className="font-mono text-xs">{row.targetUid ?? '—'}</DataTableCell>
                  <DataTableCell>{row.branchId ?? '—'}</DataTableCell>
                  <DataTableCell className="font-mono text-xs">
                    {row.details ? JSON.stringify(row.details) : '—'}
                  </DataTableCell>
                </DataTableRow>
              ))}
            </DataTableBody>
        </DataTable>
      </div>
    </>
  )
}
