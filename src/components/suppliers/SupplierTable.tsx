'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Supplier } from '@/lib/types/supplier'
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
export type SupplierRow = Omit<Supplier, 'createdAt' | 'updatedAt'> & {
  id: string
  createdAt: string
  updatedAt: string
}

export default function SupplierTable({ suppliers }: { suppliers: SupplierRow[] }) {
  const router = useRouter()
  const [search, setSearch] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const query = search.trim().toLowerCase()
  const filtered = suppliers.filter(
    (s) =>
      s.name.toLowerCase().includes(query) ||
      (s.contact.phone ?? '').toLowerCase().includes(query) ||
      (s.contact.email ?? '').toLowerCase().includes(query)
  )

  async function handleDelete(row: SupplierRow) {
    if (!confirm(`Delete ${row.name}? This cannot be undone.`)) return
    setError(null)
    setDeletingId(row.id)
    try {
      const res = await fetch(`/api/suppliers/${row.id}`, { method: 'DELETE' })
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
      <label htmlFor="supplier-search" className="sr-only">
        Search suppliers
      </label>
      <input
        id="supplier-search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by name, phone, or email…"
        className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
      />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="space-y-3 md:hidden">
        {filtered.length === 0 ? (
          <p className="rounded-2xl border border-mist bg-surface px-3 py-8 text-center text-sm text-slate shadow-[var(--shadow-card)]">
            {suppliers.length === 0 ? 'No suppliers yet — add one to get started.' : 'No suppliers match your search.'}
          </p>
        ) : (
          filtered.map((row) => (
            <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink" title={row.name}>
                  {row.name}
                </p>
                <p className="truncate text-xs text-slate">{row.contact.phone ?? '—'}</p>
              </div>
              <p className="truncate text-sm text-ink" title={row.contact.email ?? undefined}>
                {row.contact.email ?? '—'}
              </p>
              <div className="flex items-center gap-2 border-t border-mist pt-2">
                <Link
                  href={`/suppliers/${row.id}`}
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
                <DataTableHeadCell>Phone</DataTableHeadCell>
                <DataTableHeadCell>Email</DataTableHeadCell>
                <DataTableHeadCell align="right">
                  <span className="sr-only">Actions</span>
                </DataTableHeadCell>
            </DataTableHead>
            <DataTableBody>
              {filtered.length === 0 ? (
                <tr>
                  <DataTableCell colSpan={4} className="px-3 py-8 text-center text-sm text-slate">
                    {suppliers.length === 0 ? 'No suppliers yet — add one to get started.' : 'No suppliers match your search.'}
                  </DataTableCell>
                </tr>
              ) : (
                filtered.map((row) => (
                  <DataTableRow key={row.id}>
                    <DataTableCell className="max-w-[14rem] truncate" title={row.name}>
                      {row.name}
                    </DataTableCell>
                    <DataTableCell>{row.contact.phone ?? '—'}</DataTableCell>
                    <DataTableCell className="max-w-[12rem] truncate" title={row.contact.email ?? undefined}>
                      {row.contact.email ?? '—'}
                    </DataTableCell>
                    <DataTableCell align="right">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Link
                          href={`/suppliers/${row.id}`}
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
