'use client'
import Link from 'next/link'
import type { Sale } from '@/lib/types/sale'
import Badge from '@/components/ui/Badge'
import EmptyState from '@/components/ui/EmptyState'
import { Receipt } from 'lucide-react'
import { formatCurrency } from '@/lib/format'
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
// so the list page converts createdAt to an ISO string and drops the raw
// voidedAt Timestamp (a voided sale would otherwise leak one through) before
// handing rows to this table — voided status arrives pre-reduced to a boolean.
// cashierName is resolved server-side (same staff-doc lookup + graceful
// fallback-to-uid pattern getSaleDetail.ts already established for the sale
// detail page) rather than looked up here, keeping this component pure UI.
export type SaleRow = Omit<Sale, 'createdAt' | 'voidedAt' | 'saleDate'> & {
  id: string
  createdAt: string
  voided: boolean
  backdated: boolean
  cashierName: string
}

export default function SalesTable({ sales }: { sales: SaleRow[] }) {
  return (
    <div className="space-y-3">
      <div className="space-y-3 md:hidden">
        {sales.length === 0 ? (
          <EmptyState icon={Receipt} title="No sales recorded yet" description="Completed sales will appear here." />
        ) : (
          sales.map((row) => (
            <div key={row.id} className="space-y-2 rounded-2xl border border-mist bg-surface p-3 shadow-[var(--shadow-card)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm text-ink">{row.createdAt ? new Date(row.createdAt).toLocaleString() : ''}</p>
                  <p className="truncate text-xs text-slate" title={row.cashierUid}>
                    {row.cashierName}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {row.voided && <Badge tone="error">Voided</Badge>}
                  {row.backdated && <Badge tone="warning">Backdated</Badge>}
                </div>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate">
                  {row.lineItems.length} item{row.lineItems.length === 1 ? '' : 's'} · {row.payments.map((p) => p.method).join(' + ')}
                </span>
                <span className="font-mono text-ink">{formatCurrency(row.total)}</span>
              </div>
              <Link
                href={`/pos/sales/${row.id}`}
                className="inline-flex min-h-11 items-center text-marine underline underline-offset-2 transition-colors duration-200 hover:text-ink"
              >
                View
              </Link>
            </div>
          ))
        )}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)] md:block">
        <DataTable>
            <DataTableHead>
                <DataTableHeadCell>
                  Date/Time
                </DataTableHeadCell>
                <DataTableHeadCell>
                  Cashier
                </DataTableHeadCell>
                <DataTableHeadCell align="right">
                  Items
                </DataTableHeadCell>
                <DataTableHeadCell align="right">
                  Total
                </DataTableHeadCell>
                <DataTableHeadCell>
                  Payment
                </DataTableHeadCell>
                <DataTableHeadCell>
                  Status
                </DataTableHeadCell>
                <DataTableHeadCell align="right">
                  <span className="sr-only">Actions</span>
                </DataTableHeadCell>
            </DataTableHead>
            <DataTableBody>
              {sales.length === 0 ? (
                <EmptyStateRow colSpan={7} icon={Receipt} title="No sales recorded yet" description="Completed sales will appear here." />
              ) : (
                sales.map((row) => (
                  <DataTableRow key={row.id}>
                    <DataTableCell>
                      {row.createdAt ? new Date(row.createdAt).toLocaleString() : ''}
                    </DataTableCell>
                    <DataTableCell className="max-w-[10rem] truncate" title={row.cashierUid}>
                      {row.cashierName}
                    </DataTableCell>
                    <DataTableCell align="right" className="font-mono">{row.lineItems.length}</DataTableCell>
                    <DataTableCell align="right" className="font-mono">{formatCurrency(row.total)}</DataTableCell>
                    <DataTableCell>{row.payments.map((p) => p.method).join(' + ')}</DataTableCell>
                    <DataTableCell>
                      <div className="flex gap-1">
                        {row.voided && <Badge tone="error">Voided</Badge>}
                        {row.backdated && <Badge tone="warning">Backdated</Badge>}
                      </div>
                    </DataTableCell>
                    <DataTableCell align="right">
                      <Link
                        href={`/pos/sales/${row.id}`}
                        className="inline-flex min-h-11 items-center text-marine underline underline-offset-2 transition-colors duration-200 hover:text-ink"
                      >
                        View
                      </Link>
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
