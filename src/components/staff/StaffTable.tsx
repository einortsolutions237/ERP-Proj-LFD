'use client'
import { useState } from 'react'
import Button from '@/components/ui/Button'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Staff } from '@/lib/types/staff'
import EmptyState from '@/components/ui/EmptyState'
import { Users } from 'lucide-react'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
  EmptyStateRow,
} from '@/components/ui/DataTable'

// Server Components can't pass Firestore Timestamp instances to Client
// Components (Next.js only serializes plain objects across that boundary),
// so the list page converts createdAt/updatedAt to ISO strings before handing
// rows to this table.
export type StaffRow = Omit<Staff, 'createdAt' | 'updatedAt'> & {
  id: string
  branchName: string
  createdAt: string
  updatedAt: string
}

// Display-only — humanizes the raw role enum ("branch_manager" ->
// "Branch Manager") for the table cell; never used for any access decision.
function humanizeRole(role: string): string {
  return role
    .split('_')
    .map((word) => (word === 'hr' || word === 'it' ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ')
}

export default function StaffTable({ staff }: { staff: StaffRow[] }) {
  const router = useRouter()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete(row: StaffRow) {
    if (row.role === 'super_admin') return // structurally disabled below too; belt and suspenders
    if (!confirm(`Delete ${row.name}? This cannot be undone.`)) return
    setError(null)
    setDeletingId(row.id)
    try {
      const res = await fetch(`/api/staff/${row.id}`, { method: 'DELETE' })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Could not delete — check your connection and try again.')
        return
      }
      router.refresh()
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="space-y-3 md:hidden">
        {staff.length === 0 ? (
          <EmptyState icon={Users} title="No staff members yet" description="Add one to get started." />
        ) : (
          staff.map((row) => (
            <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink" title={row.name}>
                    {row.name}
                  </p>
                  <p className="truncate text-xs text-slate" title={row.email}>
                    {row.email}
                  </p>
                </div>
                {row.employment?.status === 'active' ? (
                  <span className="inline-block shrink-0 rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                    active
                  </span>
                ) : row.employment?.status === 'inactive' ? (
                  <span className="inline-block shrink-0 rounded-full bg-slate/10 px-2 py-0.5 text-xs font-medium text-slate">
                    inactive
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-slate">{row.employment?.status ?? '—'}</span>
                )}
              </div>
              <p className="text-sm text-ink">{humanizeRole(row.role)}</p>
              <p className="truncate text-xs text-slate" title={row.branchName}>
                {row.branchName}
              </p>
              <p className="truncate text-xs text-slate" title={row.department ?? undefined}>
                {row.department ?? '—'}
              </p>
              <div className="flex items-center gap-2 border-t border-mist pt-2">
                <Link
                  href={`/staff/${row.id}`}
                  className="inline-flex min-h-11 items-center rounded-lg px-2 text-marine transition-colors duration-200 hover:bg-mist"
                >
                  Edit
                </Link>
                <Button
                  variant="ghost"
                  disabled={row.role === 'super_admin' || deletingId === row.id}
                  onClick={() => handleDelete(row)}
                  className="min-h-11 rounded-lg px-2 text-danger hover:bg-danger/10"
                >
                  {deletingId === row.id ? 'Deleting…' : 'Delete'}
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
        <DataTable>
            <DataTableHead>
                <DataTableHeadCell>Name</DataTableHeadCell>
                <DataTableHeadCell>Email</DataTableHeadCell>
                <DataTableHeadCell>Role</DataTableHeadCell>
                <DataTableHeadCell>Branch</DataTableHeadCell>
                <DataTableHeadCell>Department</DataTableHeadCell>
                <DataTableHeadCell>Status</DataTableHeadCell>
                <DataTableHeadCell align="right">
                  <span className="sr-only">Actions</span>
                </DataTableHeadCell>
            </DataTableHead>
            <DataTableBody>
              {staff.length === 0 ? (
                <EmptyStateRow colSpan={7} icon={Users} title="No staff members yet" description="Add one to get started." />
              ) : (
                staff.map((row) => (
                  <DataTableRow key={row.id}>
                    <DataTableCell className="max-w-[12rem] truncate" title={row.name}>
                      {row.name}
                    </DataTableCell>
                    <DataTableCell className="max-w-[14rem] truncate" title={row.email}>
                      {row.email}
                    </DataTableCell>
                    <DataTableCell>{humanizeRole(row.role)}</DataTableCell>
                    <DataTableCell className="max-w-[10rem] truncate" title={row.branchName}>
                      {row.branchName}
                    </DataTableCell>
                    <DataTableCell className="max-w-[10rem] truncate" title={row.department ?? undefined}>
                      {row.department ?? '—'}
                    </DataTableCell>
                    <DataTableCell>
                      {row.employment?.status === 'active' ? (
                        <span className="inline-block rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                          active
                        </span>
                      ) : row.employment?.status === 'inactive' ? (
                        <span className="inline-block rounded-full bg-slate/10 px-2 py-0.5 text-xs font-medium text-slate">
                          inactive
                        </span>
                      ) : (
                        row.employment?.status ?? '—'
                      )}
                    </DataTableCell>
                    <DataTableCell align="right">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Link
                          href={`/staff/${row.id}`}
                          className="inline-flex min-h-11 items-center rounded-lg px-2 text-marine transition-colors duration-200 hover:bg-mist"
                        >
                          Edit
                        </Link>
                        <Button
                          variant="ghost"
                          disabled={row.role === 'super_admin' || deletingId === row.id}
                          onClick={() => handleDelete(row)}
                          className="min-h-11 rounded-lg px-2 text-danger hover:bg-danger/10"
                        >
                          {deletingId === row.id ? 'Deleting…' : 'Delete'}
                        </Button>
                      </div>
                    </DataTableCell>
                  </DataTableRow>
                ))
              )}
            </DataTableBody>
        </DataTable>
      </div>
    </div>
  )
}
