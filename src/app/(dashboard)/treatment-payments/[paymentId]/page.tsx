import { notFound, redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getTreatmentPaymentDetail } from '@/lib/clinical/getTreatmentPaymentDetail'
import { formatCurrency } from '@/lib/format'
import PrintReceiptButton from '@/components/pos/PrintReceiptButton'
import Badge from '@/components/ui/Badge'
import Link from 'next/link'
import { MessageCircle, Mail, Globe } from 'lucide-react'
import { cn } from '@/lib/cn'

const PAYMENT_METHOD_LABELS: Record<'cash' | 'mtn_momo' | 'orange_money', string> = {
  cash: 'Cash',
  mtn_momo: 'MTN MoMo',
  orange_money: 'Orange Money',
}

export default async function TreatmentPaymentDetailPage({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params

  let user
  try {
    user = await requireCapability('clinical.treatmentPlan.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const payment = await getTreatmentPaymentDetail(paymentId, user)
  if (!payment) notFound()

  const createdAtDisplay = new Date(payment.createdAt).toLocaleString()

  return (
    <div className="space-y-8">
      {/* ---- On-screen detail view (hidden from the printed page) ---- */}
      <div className="mx-auto mt-4 max-w-4xl space-y-8 print:hidden">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-ink">Treatment payment receipt</h1>
            <p className="text-sm text-slate">
              {createdAtDisplay} &middot; {payment.branchName} &middot; Recorded by {payment.recordedByName}
            </p>
            <p className="text-sm text-slate">Patient: {payment.customerName}</p>
            {payment.installmentsNewlyMet.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {payment.installmentsNewlyMet.map((index) => (
                  <Badge key={index} tone="success">
                    Installment {index} complete
                  </Badge>
                ))}
              </div>
            )}
            <p className="mt-2 text-sm text-slate">
              <Link href={`/customers/${payment.customerId}`} className="text-marine underline-offset-2 hover:underline">
                Back to patient
              </Link>
            </p>
          </div>
          <PrintReceiptButton />
        </div>

        <div className="max-w-sm space-y-1 rounded-2xl border border-mist bg-surface p-4 text-sm shadow-[var(--shadow-card)]">
          <div className="flex justify-between">
            <span className="text-slate">This payment ({PAYMENT_METHOD_LABELS[payment.method]})</span>
            <span className="font-mono text-ink">{formatCurrency(payment.amount)}</span>
          </div>
          {payment.reference && (
            <div className="flex justify-between">
              <span className="text-slate">Reference</span>
              <span className="font-mono text-ink">{payment.reference}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-mist pt-1">
            <span className="text-slate">Plan total cost</span>
            <span className="font-mono text-ink">{formatCurrency(payment.totalCost)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate">Paid through this payment</span>
            <span className="font-mono text-ink">{formatCurrency(payment.amountPaidThroughThisPayment)}</span>
          </div>
          <div className="flex justify-between font-semibold">
            <span className="text-ink">Balance remaining</span>
            <span className="font-mono text-ink">{formatCurrency(payment.balanceRemainingAfterThisPayment)}</span>
          </div>
        </div>
      </div>

      {/* ---- Print-only receipt (invisible on screen, the only thing that
          prints). Mirrors the sale REÇU's design exactly (same logo,
          tagline, A5 landscape, signature lines, contact footer — see
          pos/sales/[id]/page.tsx and
          docs/superpowers/plans/2026-09-15-phase-48-custom-receipt-design.md)
          but with treatment-plan content instead of a line-item table,
          since an installment payment has no cart. ---- */}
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
            <span className="text-xl font-bold">REÇU DE TRAITEMENT</span>{' '}
            <span className="text-xl font-bold text-[#c0392b]">
              {payment.receiptNumber != null ? String(payment.receiptNumber).padStart(7, '0') : '—'}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-4 border-b border-black pb-1 text-xs">
            <span>NOM DU BÉNÉFICIAIRE: {payment.customerName}</span>
            <span className="shrink-0">Date: {createdAtDisplay}</span>
          </div>

          <table className="w-full border-collapse border border-black text-xs">
            <thead>
              <tr>
                <th className="border border-black px-2 py-1 text-left">Désignation</th>
                <th className="border border-black px-2 py-1 text-right">Montant</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-black px-2 py-1">
                  Paiement de traitement ({PAYMENT_METHOD_LABELS[payment.method]}
                  {payment.reference ? `, ${payment.reference}` : ''})
                </td>
                <td className="border border-black px-2 py-1 text-right font-mono">{formatCurrency(payment.amount)}</td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1">Coût total du traitement</td>
                <td className="border border-black px-2 py-1 text-right font-mono">{formatCurrency(payment.totalCost)}</td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1">Total payé à ce jour</td>
                <td className="border border-black px-2 py-1 text-right font-mono">
                  {formatCurrency(payment.amountPaidThroughThisPayment)}
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2 py-1 font-bold">Reste à payer</td>
                <td
                  className={cn(
                    'border border-black px-2 py-1 text-right font-mono font-bold',
                    payment.balanceRemainingAfterThisPayment > 0 && 'text-[#c0392b]'
                  )}
                >
                  {formatCurrency(payment.balanceRemainingAfterThisPayment)}
                </td>
              </tr>
            </tbody>
          </table>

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

          <p className="text-[10px] text-slate">Reçu par: {payment.recordedByName}</p>
        </div>
      </div>
    </div>
  )
}
