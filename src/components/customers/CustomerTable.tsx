'use client'
import { useState } from 'react'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { Users, Search } from 'lucide-react'
import Link from 'next/link'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
  EmptyStateRow,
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
          customers.length === 0 ? (
            <EmptyState icon={Users} title="No customers yet" description="Add one to get started." />
          ) : (
            <EmptyState
              icon={Search}
              title={`No customers match "${search}"`}
              action={
                <Button variant="link" onClick={() => setSearch('')} className="underline-offset-2">
                  Clear search
                </Button>
              }
            />
          )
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
                customers.length === 0 ? (
                  <EmptyStateRow colSpan={4} icon={Users} title="No customers yet" description="Add one to get started." />
                ) : (
                  <EmptyStateRow
                    colSpan={4}
                    icon={Search}
                    title={`No customers match "${search}"`}
                    action={
                      <Button variant="link" onClick={() => setSearch('')} className="underline-offset-2">
                        Clear search
                      </Button>
                    }
                  />
                )
              )}
            </DataTableBody>
        </DataTable>
      </div>
    </div>
  )
}
