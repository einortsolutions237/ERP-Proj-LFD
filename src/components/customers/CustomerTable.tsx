'use client'
import { useState } from 'react'
import Link from 'next/link'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
} from '@/components/ui/DataTable'

// List page only ever needs these fields for the row — keeping the row type
// narrow (rather than the full Customer, which carries Timestamps) means
// there's no Timestamp-serialization boundary to get wrong here at all.
export interface CustomerRow {
  id: string
  name: string
  phone: string
  email: string | null
}

export default function CustomerTable({ customers }: { customers: CustomerRow[] }) {
  const [search, setSearch] = useState('')

  const query = search.trim().toLowerCase()
  const filtered = customers.filter(
    (c) => c.name.toLowerCase().includes(query) || c.phone.toLowerCase().includes(query)
  )

  return (
    <div className="space-y-3">
      <label htmlFor="customer-search" className="sr-only">
        Search customers by name or phone
      </label>
      <input
        id="customer-search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by name or phone…"
        className="w-full rounded-lg border border-mist bg-paper px-3 py-2 text-ink placeholder:text-slate focus:border-marine"
      />
      <div className="space-y-3 md:hidden">
        {filtered.length === 0 ? (
          <p className="rounded-2xl border border-mist bg-surface px-3 py-8 text-center text-sm text-slate shadow-[var(--shadow-card)]">
            {customers.length === 0 ? (
              'No customers yet — add one to get started.'
            ) : (
              <>
                No customers match &ldquo;{search}&rdquo;.{' '}
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="text-marine underline-offset-2 hover:underline"
                >
                  Clear search
                </button>
              </>
            )}
          </p>
        ) : (
          filtered.map((row) => (
            <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink" title={row.name}>
                  {row.name}
                </p>
                <p className="truncate text-xs text-slate">{row.phone}</p>
              </div>
              <p className="truncate text-sm text-ink" title={row.email ?? undefined}>
                {row.email ?? '—'}
              </p>
              <div className="flex items-center gap-2 border-t border-mist pt-2">
                <Link
                  href={`/customers/${row.id}`}
                  className="inline-flex min-h-11 items-center rounded-lg px-2 text-marine transition-colors duration-200 hover:bg-mist"
                >
                  View
                </Link>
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
              {filtered.map((row) => (
                <DataTableRow key={row.id}>
                  <DataTableCell className="max-w-[14rem] truncate" title={row.name}>
                    {row.name}
                  </DataTableCell>
                  <DataTableCell>{row.phone}</DataTableCell>
                  <DataTableCell className="max-w-[12rem] truncate" title={row.email ?? undefined}>
                    {row.email ?? '—'}
                  </DataTableCell>
                  <DataTableCell align="right">
                    <Link
                      href={`/customers/${row.id}`}
                      className="inline-flex min-h-11 items-center rounded-lg px-2 text-marine transition-colors duration-200 hover:bg-mist"
                    >
                      View
                    </Link>
                  </DataTableCell>
                </DataTableRow>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <DataTableCell colSpan={4} className="px-3 py-8 text-center text-sm text-slate">
                    {customers.length === 0 ? (
                      'No customers yet — add one to get started.'
                    ) : (
                      <>
                        No customers match &ldquo;{search}&rdquo;.{' '}
                        <button
                          type="button"
                          onClick={() => setSearch('')}
                          className="text-marine underline-offset-2 hover:underline"
                        >
                          Clear search
                        </button>
                      </>
                    )}
                  </DataTableCell>
                </tr>
              )}
            </DataTableBody>
        </DataTable>
      </div>
    </div>
  )
}
