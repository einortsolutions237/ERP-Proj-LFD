'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Department } from '@/lib/types/department'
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
// so the list page converts createdAt/updatedAt to ISO strings before handing
// rows to this table.
export type DepartmentRow = Omit<Department, 'createdAt' | 'updatedAt'> & {
  id: string
  createdAt: string
  updatedAt: string
}

export default function DepartmentTable({ departments }: { departments: DepartmentRow[] }) {
  const router = useRouter()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete(row: DepartmentRow) {
    if (!confirm(`Delete ${row.name}? This cannot be undone.`)) return
    setError(null)
    setDeletingId(row.id)
    try {
      const res = await fetch(`/api/departments/${row.id}`, { method: 'DELETE' })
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
        {departments.length === 0 ? (
          <p className="rounded-2xl border border-mist bg-surface px-3 py-8 text-center text-sm text-slate shadow-[var(--shadow-card)]">
            No departments yet — add one to get started.
          </p>
        ) : (
          departments.map((row) => (
            <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink" title={row.name}>
                    {row.name}
                  </p>
                </div>
                {row.active ? (
                  <span className="inline-block shrink-0 rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                    active
                  </span>
                ) : (
                  <span className="inline-block shrink-0 rounded-full bg-slate/10 px-2 py-0.5 text-xs font-medium text-slate">
                    inactive
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 border-t border-mist pt-2">
                <Link
                  href={`/departments/${row.id}`}
                  className="inline-flex min-h-11 items-center rounded-lg px-2 text-marine transition-colors duration-200 hover:bg-mist"
                >
                  Edit
                </Link>
                <button
                  type="button"
                  disabled={deletingId === row.id}
                  onClick={() => handleDelete(row)}
                  className="inline-flex min-h-11 items-center rounded-lg px-2 text-danger transition-colors duration-200 hover:bg-danger/10 disabled:opacity-50"
                >
                  {deletingId === row.id ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
        <DataTable>
            <DataTableHead>
                <DataTableHeadCell>Name</DataTableHeadCell>
                <DataTableHeadCell>Status</DataTableHeadCell>
                <DataTableHeadCell align="right">
                  <span className="sr-only">Actions</span>
                </DataTableHeadCell>
            </DataTableHead>
            <DataTableBody>
              {departments.length === 0 ? (
                <tr>
                  <DataTableCell colSpan={3} className="px-3 py-8 text-center text-sm text-slate">
                    No departments yet — add one to get started.
                  </DataTableCell>
                </tr>
              ) : (
                departments.map((row) => (
                  <DataTableRow key={row.id}>
                    <DataTableCell className="max-w-[14rem] truncate" title={row.name}>
                      {row.name}
                    </DataTableCell>
                    <DataTableCell>
                      {row.active ? (
                        <span className="inline-block rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                          active
                        </span>
                      ) : (
                        <span className="inline-block rounded-full bg-slate/10 px-2 py-0.5 text-xs font-medium text-slate">
                          inactive
                        </span>
                      )}
                    </DataTableCell>
                    <DataTableCell align="right">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Link
                          href={`/departments/${row.id}`}
                          className="inline-flex min-h-11 items-center rounded-lg px-2 text-marine transition-colors duration-200 hover:bg-mist"
                        >
                          Edit
                        </Link>
                        <button
                          type="button"
                          disabled={deletingId === row.id}
                          onClick={() => handleDelete(row)}
                          className="inline-flex min-h-11 items-center rounded-lg px-2 text-danger transition-colors duration-200 hover:bg-danger/10 disabled:opacity-50"
                        >
                          {deletingId === row.id ? 'Deleting…' : 'Delete'}
                        </button>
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
