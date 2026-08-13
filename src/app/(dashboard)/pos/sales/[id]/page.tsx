import { notFound, redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { hasEffectiveCapability } from '@/lib/auth/permissions'
import { getSaleDetail } from '@/lib/pos/getSaleDetail'
import { formatCurrency } from '@/lib/format'
import VoidSaleButton from '@/components/pos/VoidSaleButton'
import PrintReceiptButton from '@/components/pos/PrintReceiptButton'
import Badge, { type BadgeTone } from '@/components/ui/Badge'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
} from '@/components/ui/DataTable'
import type { PendingDeliveryStatus } from '@/lib/types/pendingDelivery'

const DELIVERY_STATUS_TONE: Record<PendingDeliveryStatus, BadgeTone> = {
  pending: 'warning',
  fulfilled: 'success',
  cancelled: 'neutral',
}

export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  let user
  try {
    user = await requireCapability('pos.sale.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const sale = await getSaleDetail(id, user)
  if (!sale) notFound()

  const createdAtDisplay = new Date(sale.createdAt).toLocaleString()

  return (
    <div className="space-y-8">
      {/* ---- On-screen detail view (hidden from the printed page) ---- */}
      <div className="mx-auto mt-4 max-w-4xl space-y-8 print:hidden">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-ink">Sale detail</h1>
            <p className="text-sm text-slate">
              {createdAtDisplay} &middot; {sale.branchName} &middot; Cashier {sale.cashierName}
            </p>
            {sale.customerName && <p className="text-sm text-slate">Customer: {sale.customerName}</p>}
            {sale.voided ? (
              <div className="mt-2 space-y-1">
                <Badge tone="error">Voided</Badge>
                <p className="text-sm text-slate">
                  Voided {sale.voidedAt ? new Date(sale.voidedAt).toLocaleString() : ''} by {sale.voidedByName} —{' '}
                  {sale.voidReason}
                </p>
              </div>
            ) : (
              hasEffectiveCapability(user, 'pos.sale.void') && (
                <div className="mt-2">
                  <VoidSaleButton saleId={id} />
                </div>
              )
            )}
          </div>
          <PrintReceiptButton />
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-medium text-ink">Line items</h2>
          <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
            <DataTable>
                <DataTableHead>
                    <DataTableHeadCell>Item</DataTableHeadCell>
                    <DataTableHeadCell>Type</DataTableHeadCell>
                    <DataTableHeadCell align="right">
                      Unit Price
                    </DataTableHeadCell>
                    <DataTableHeadCell align="right">Qty</DataTableHeadCell>
                    <DataTableHeadCell align="right">
                      Line Total
                    </DataTableHeadCell>
                </DataTableHead>
                <DataTableBody>
                  {sale.lineItems.map((line, i) => (
                    <DataTableRow key={i}>
                      <DataTableCell className="max-w-[16rem] truncate" title={line.name}>
                        {line.name}
                      </DataTableCell>
                      <DataTableCell>{line.type}</DataTableCell>
                      <DataTableCell align="right" className="font-mono">{formatCurrency(line.unitPrice)}</DataTableCell>
                      <DataTableCell align="right" className="font-mono">{line.quantity}</DataTableCell>
                      <DataTableCell align="right" className="font-mono">{formatCurrency(line.lineTotal)}</DataTableCell>
                    </DataTableRow>
                  ))}
                </DataTableBody>
            </DataTable>
          </div>
        </div>

        <div className="max-w-xs space-y-1 rounded-2xl border border-mist bg-surface p-4 text-sm shadow-[var(--shadow-card)]">
          <div className="flex justify-between">
            <span className="text-slate">Subtotal</span>
            <span className="font-mono text-ink">{formatCurrency(sale.subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate">Discount</span>
            <span className="font-mono text-ink">{formatCurrency(sale.discountAmount)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate">Tax</span>
            <span className="font-mono text-ink">{formatCurrency(sale.taxAmount)}</span>
          </div>
          <div className="flex justify-between border-t border-mist pt-1 font-semibold">
            <span className="text-ink">Total</span>
            <span className="font-mono text-ink">{formatCurrency(sale.total)}</span>
          </div>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-medium text-ink">Payments</h2>
          <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
            <DataTable>
                <DataTableHead>
                    <DataTableHeadCell>
                      Method
                    </DataTableHeadCell>
                    <DataTableHeadCell align="right">
                      Amount
                    </DataTableHeadCell>
                    <DataTableHeadCell>
                      Reference
                    </DataTableHeadCell>
                </DataTableHead>
                <DataTableBody>
                  {sale.payments.map((p, i) => (
                    <DataTableRow key={i}>
                      <DataTableCell>{p.method}</DataTableCell>
                      <DataTableCell align="right" className="font-mono">{formatCurrency(p.amount)}</DataTableCell>
                      <DataTableCell className="max-w-[10rem] truncate" title={p.reference ?? undefined}>
                        {p.reference ?? '—'}
                      </DataTableCell>
                    </DataTableRow>
                  ))}
                </DataTableBody>
            </DataTable>
          </div>
        </div>

        {sale.pendingDeliveries.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-lg font-medium text-ink">Pending deliveries from this sale</h2>
            <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
              <DataTable>
                  <DataTableHead>
                      <DataTableHeadCell>
                        Product
                      </DataTableHeadCell>
                      <DataTableHeadCell align="right">
                        Qty owed
                      </DataTableHeadCell>
                      <DataTableHeadCell>
                        Status
                      </DataTableHeadCell>
                  </DataTableHead>
                  <DataTableBody>
                    {sale.pendingDeliveries.map((d) => (
                      <DataTableRow key={d.id}>
                        <DataTableCell className="max-w-[16rem] truncate" title={d.productName}>
                          {d.productName}
                        </DataTableCell>
                        <DataTableCell align="right" className="font-mono">{d.quantityOwed}</DataTableCell>
                        <DataTableCell>
                          <Badge tone={DELIVERY_STATUS_TONE[d.status] ?? 'neutral'}>{d.status}</Badge>
                          {d.status === 'fulfilled' && (
                            <span className="ml-2 text-xs text-slate">
                              {d.fulfilledByName ? `by ${d.fulfilledByName}` : ''}
                              {d.fulfilledAt ? ` on ${new Date(d.fulfilledAt).toLocaleString()}` : ''}
                            </span>
                          )}
                        </DataTableCell>
                      </DataTableRow>
                    ))}
                  </DataTableBody>
              </DataTable>
            </div>
          </div>
        )}
      </div>

      {/* ---- Print-only receipt (invisible on screen, the only thing that
          prints). Plain black-on-white — receipts print on B/W printers, so
          this deliberately does not use the ink/marine/etc. color tokens. ---- */}
      <div className="hidden print:block print:p-6 print:text-black">
        <div className="mx-auto max-w-sm space-y-3 text-sm">
          <div className="text-center">
            <p className="text-base font-semibold">LFD Services</p>
            <p>{sale.branchName}</p>
            <p>{createdAtDisplay}</p>
          </div>
          {sale.voided && <p className="text-center font-semibold">*** VOIDED ***</p>}
          <div className="border-t border-black/40 pt-2">
            {sale.lineItems.map((line, i) => (
              <div key={i} className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate">
                  {line.name} × {line.quantity}
                </span>
                <span className="shrink-0 font-mono">{formatCurrency(line.lineTotal)}</span>
              </div>
            ))}
          </div>
          <div className="space-y-1 border-t border-black/40 pt-2">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-mono">{formatCurrency(sale.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>Discount</span>
              <span className="font-mono">{formatCurrency(sale.discountAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span>Tax</span>
              <span className="font-mono">{formatCurrency(sale.taxAmount)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Total</span>
              <span className="font-mono">{formatCurrency(sale.total)}</span>
            </div>
          </div>
          <div className="space-y-1 border-t border-black/40 pt-2">
            {sale.payments.map((p, i) => (
              <div key={i} className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate">
                  {p.method}
                  {p.reference ? ` (${p.reference})` : ''}
                </span>
                <span className="shrink-0 font-mono">{formatCurrency(p.amount)}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-black/40 pt-2 text-xs">
            <p>Cashier: {sale.cashierName}</p>
            {sale.customerName && <p>Customer: {sale.customerName}</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
