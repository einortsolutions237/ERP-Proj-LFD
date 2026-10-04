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
import { MessageCircle, Mail, Globe } from 'lucide-react'

const DELIVERY_STATUS_TONE: Record<PendingDeliveryStatus, BadgeTone> = {
  pending: 'warning',
  fulfilled: 'success',
  cancelled: 'neutral',
}

const PAYMENT_METHOD_LABELS: Record<'cash' | 'mtn_momo' | 'orange_money', string> = {
  cash: 'Cash',
  mtn_momo: 'MTN MoMo',
  orange_money: 'Orange Money',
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
  const saleDateDisplay = new Date(sale.saleDate).toLocaleDateString(undefined, { timeZone: 'UTC' })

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
            {sale.backdated && (
              <div className="mt-2 space-y-1">
                <Badge tone="warning">Backdated</Badge>
                <p className="text-sm text-slate">
                  Dated {saleDateDisplay}, entered {createdAtDisplay} — {sale.saleDateReason}
                </p>
              </div>
            )}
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
          prints). Matches the company's paper REÇU form exactly, per
          docs/superpowers/plans/2026-09-15-phase-48-custom-receipt-design.md
          — unlike the rest of this app's print styling, this uses the real
          brand colors (green/red) by explicit design request, not the
          plain-black-and-white convention the old version of this block
          used. ---- */}
      <div className="hidden print:block print:p-2 print:text-black">
        <div className="mx-auto max-w-2xl space-y-3 text-sm">
          <div className="flex items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- fixed small local asset (public/logo.png), next/image's runtime optimizer is unneeded overhead for a single 128x128 static icon */}
            <img src="/logo.png" alt="LFD Services" className="h-20 w-20 shrink-0 object-contain" />
            <div className="flex-1 pt-4 text-center">
              <p className="text-lg font-extrabold uppercase leading-tight text-[#0f7a3c]">
                {"L'AMBASSADE DU BIEN-ETRE & L'ACCOMPLISSEMENT"}
              </p>
            </div>
          </div>

          <div className="text-center">
            <span className="text-xl font-bold">REÇU</span>{' '}
            <span className="text-xl font-bold text-[#c0392b]">
              {sale.receiptNumber != null ? String(sale.receiptNumber).padStart(7, '0') : '—'}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-4 border-b border-black pb-1 text-xs">
            <span>NOM DU BÉNÉFICIAIRE: {sale.customerName ?? 'Client de passage'}</span>
            <span className="shrink-0">Date: {saleDateDisplay}</span>
          </div>

          {sale.voided && <p className="text-center text-sm font-semibold">*** ANNULÉ ***</p>}

          <table className="w-full border-collapse border border-black text-xs">
            <thead>
              <tr>
                <th className="border border-black px-2 py-1 text-left">Qté</th>
                <th className="border border-black px-2 py-1 text-left">Désignation</th>
                <th className="border border-black px-2 py-1 text-right">P.U</th>
                <th className="border border-black px-2 py-1 text-right">TOTAL</th>
              </tr>
            </thead>
            <tbody>
              {sale.lineItems.map((line, i) => (
                <tr key={i}>
                  <td className="border border-black px-2 py-1">{line.quantity}</td>
                  <td className="border border-black px-2 py-1">{line.name}</td>
                  <td className="border border-black px-2 py-1 text-right font-mono">{formatCurrency(line.unitPrice)}</td>
                  <td className="border border-black px-2 py-1 text-right font-mono">{formatCurrency(line.lineTotal)}</td>
                </tr>
              ))}
              <tr>
                <td className="border border-black px-2 py-1 text-right font-bold" colSpan={3}>
                  TOTAL
                </td>
                <td className="border border-black px-2 py-1 text-right font-mono font-bold">{formatCurrency(sale.total)}</td>
              </tr>
            </tbody>
          </table>

          <div className="space-y-0.5 text-xs">
            {sale.payments.map((p, i) => (
              <div key={i} className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate">
                  {PAYMENT_METHOD_LABELS[p.method]}
                  {p.reference ? ` (${p.reference})` : ''}
                </span>
                <span className="shrink-0 font-mono">{formatCurrency(p.amount)}</span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-6 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold">Avance</span>
              <span className="border border-black px-3 py-1 font-mono text-xs">{formatCurrency(sale.total)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold">Reste</span>
              <span className="border border-black px-3 py-1 font-mono text-xs">{formatCurrency(0)}</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-6 pt-4 text-xs">
            <span className="font-medium">La Caisse</span>
            <span className="font-medium">Le Client</span>
          </div>

          <div className="flex items-center justify-between gap-4 border-y-2 border-[#0f7a3c] py-1 text-[10px] text-[#0f7a3c]">
            <span className="flex items-center gap-1">
              <MessageCircle className="h-3 w-3" aria-hidden="true" /> (+237) 671 83 60 02
            </span>
            <span className="flex items-center gap-1">
              <Mail className="h-3 w-3" aria-hidden="true" /> lfd-services@yahoo.com
            </span>
            <span className="flex items-center gap-1">
              <Globe className="h-3 w-3" aria-hidden="true" /> www.lfdstableproductshop.org
            </span>
          </div>

          <p className="text-[10px] text-slate">Cashier: {sale.cashierName}</p>
        </div>
      </div>
    </div>
  )
}
