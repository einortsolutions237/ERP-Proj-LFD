'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Branch } from '@/lib/types/branch'
import Alert from '@/components/ui/Alert'

// Server Components can't pass Firestore Timestamp instances to Client
// Components (Next.js only serializes plain objects across that boundary),
// so the list page converts createdAt/updatedAt to ISO strings before handing
// rows to this table.
export type BranchRow = Omit<Branch, 'createdAt' | 'updatedAt'> & {
  id: string
  createdAt: string
  updatedAt: string
}

export default function BranchTable({ branches }: { branches: BranchRow[] }) {
  const router = useRouter()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete(row: BranchRow) {
    if (!confirm(`Delete ${row.name}? This cannot be undone.`)) return
    setError(null)
    setDeletingId(row.id)
    try {
      const res = await fetch(`/api/branches/${row.id}`, { method: 'DELETE' })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error ?? 'Delete failed')
        return
      }
      router.refresh()
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="error" inline>{error}</Alert>}
      <div className="space-y-3 md:hidden">
        {branches.length === 0 ? (
          <p className="rounded-2xl border border-mist bg-surface px-3 py-8 text-center text-sm text-slate shadow-[var(--shadow-card)]">
            No branches yet — add one to get started.
          </p>
        ) : (
          branches.map((row) => (
            <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink" title={row.name}>
                    {row.name}
                  </p>
                  <p className="truncate text-xs text-slate" title={row.address}>
                    {row.address}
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
              <p className="truncate text-sm text-ink">{row.phone ?? '—'}</p>
              <div className="flex items-center gap-2 border-t border-mist pt-2">
                <Link
                  href={`/branches/${row.id}`}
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
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-mist/40">
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">Name</th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">Address</th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">Phone</th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate">Status</th>
              <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate" />
            </tr>
          </thead>
          <tbody className="divide-y divide-mist">
            {branches.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-sm text-slate">
                  No branches yet — add one to get started.
                </td>
              </tr>
            )}
            {branches.map((row) => (
              <tr key={row.id} className="hover:bg-mist/40 transition-colors duration-200">
                <td className="px-3 py-2 text-ink">{row.name}</td>
                <td className="px-3 py-2 text-ink">{row.address}</td>
                <td className="px-3 py-2 text-ink">{row.phone ?? '—'}</td>
                <td className="px-3 py-2 text-ink">
                  {row.active ? (
                    <span className="inline-block rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                      active
                    </span>
                  ) : (
                    <span className="inline-block rounded-full bg-slate/10 px-2 py-0.5 text-xs font-medium text-slate">
                      inactive
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 space-x-3">
                  <Link href={`/branches/${row.id}`} className="text-marine underline-offset-2 hover:underline">
                    Edit
                  </Link>
                  <button
                    type="button"
                    disabled={deletingId === row.id}
                    onClick={() => handleDelete(row)}
                    className="text-danger underline-offset-2 hover:underline disabled:text-slate disabled:no-underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
