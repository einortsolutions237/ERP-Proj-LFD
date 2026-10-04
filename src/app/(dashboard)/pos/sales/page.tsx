import { redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { isBranchLocked } from '@/lib/auth/permissions'
import { isBackdatedSale } from '@/lib/pos/isBackdatedSale'
import SalesTable, { type SaleRow } from '@/components/pos/SalesTable'
import PageHeader from '@/components/ui/PageHeader'
import Card from '@/components/ui/Card'
import StatSummary from '@/components/ui/StatSummary'
import { formatCurrency } from '@/lib/format'
import { TrendingUp, Receipt } from 'lucide-react'

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export default async function SalesLogPage() {
  let user
  try {
    user = await requireCapability('pos.sale.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const db = getAdminFirestore()
  const snap = isBranchLocked(user.role)
    ? await db.collection('sales').where('branchId', '==', user.branchId).orderBy('createdAt', 'desc').get()
    : await db.collection('sales').orderBy('createdAt', 'desc').get()

  // Resolve cashierUid -> a display name, same batched-lookup-with-fallback
  // pattern getSaleDetail.ts already established for the sale detail page —
  // reused here rather than inventing a new one, per this phase's brief.
  const uniqueCashierUids = Array.from(new Set(snap.docs.map((d) => d.data().cashierUid as string).filter(Boolean)))
  const staffDocs = await Promise.all(uniqueCashierUids.map((uid) => db.collection('staff').doc(uid).get()))
  const cashierNames: Record<string, string> = {}
  uniqueCashierUids.forEach((uid, i) => {
    cashierNames[uid] = (staffDocs[i].data()?.name as string | undefined) ?? uid
  })

  const sales: SaleRow[] = snap.docs.map((d) => {
    const { voidedAt, saleDate, ...data } = d.data()
    return {
      id: d.id,
      ...data,
      createdAt: data.createdAt?.toDate?.().toISOString() ?? '',
      voided: voidedAt != null,
      backdated: saleDate && data.createdAt ? isBackdatedSale(saleDate.toDate(), data.createdAt.toDate()) : false,
      cashierName: cashierNames[data.cashierUid as string] ?? (data.cashierUid as string),
    } as SaleRow
  })

  const today = new Date()
  // "Today" is computed from each sale's saleDate (the business date, same
  // field buildSalesReport/revenueTrend now filter on), not createdAt (the
  // entry timestamp) — matching this feature's core decision that a day's
  // revenue means sales dated that day. Falls back to createdAt when
  // saleDate is absent (pre-feature sales, before the backfill script
  // runs), so no sale is silently dropped from this count either. Computed
  // from the raw docs, not the already-built `sales` array, so the raw
  // saleDate Timestamp never has to cross into the SalesTable Client
  // Component.
  const todaySaleIds = new Set(
    snap.docs
      .filter((d) => {
        const data = d.data()
        const effectiveSaleDate = data.saleDate?.toDate?.() ?? data.createdAt?.toDate?.()
        return effectiveSaleDate ? isSameDay(effectiveSaleDate, today) : false
      })
      .map((d) => d.id)
  )
  const todaySales = sales.filter((s) => todaySaleIds.has(s.id))
  const todayRevenue = todaySales.filter((s) => !s.voided).reduce((sum, s) => sum + s.total, 0)
  const todayVoidedCount = todaySales.filter((s) => s.voided).length

  return (
    <div className="mt-6 space-y-6">
      <PageHeader title="Sales log" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <StatSummary
            count={formatCurrency(todayRevenue)}
            label="Revenue today"
            icon={TrendingUp}
            delta={todayVoidedCount > 0 ? `${todayVoidedCount} voided sale${todayVoidedCount === 1 ? '' : 's'} excluded` : undefined}
          />
        </Card>
        <Card>
          <StatSummary count={todaySales.length} label="Transactions today" icon={Receipt} />
        </Card>
      </div>
      <SalesTable sales={sales} />
    </div>
  )
}
