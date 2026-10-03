import { getAdminFirestore } from '@/lib/firebase/admin'
import type { TreatmentPayment } from '@/lib/types/treatmentPlan'

// Same date-range validation shape as buildSalesReport, so the two report
// pages behave identically from the user's point of view.
export class ReportValidationError extends Error {}

function defaultRange(): { start: Date; end: Date } {
  const end = new Date()
  end.setUTCHours(23, 59, 59, 999)
  const start = new Date(end)
  start.setUTCDate(start.getUTCDate() - 30)
  start.setUTCHours(0, 0, 0, 0)
  return { start, end }
}

function parseRange(startParam: string | null, endParam: string | null): { start: Date; end: Date } | 'invalid-date' | 'invalid-order' | null {
  if (!startParam && !endParam) return defaultRange()
  if (!startParam || !endParam) return null
  const start = new Date(`${startParam}T00:00:00.000Z`)
  const end = new Date(`${endParam}T23:59:59.999Z`)
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return 'invalid-date'
  if (end < start) return 'invalid-order'
  return { start, end }
}

export interface TreatmentIncomeReportRow {
  id: string
  customerId: string
  customerName: string
  amount: number
  method: TreatmentPayment['method']
  createdAt: string
}

export interface TreatmentIncomeReport {
  range: { start: string; end: string }
  totalIncome: number
  paymentCount: number
  byBranch: Array<{ branchId: string; branchName: string; amount: number; count: number }>
  payments: TreatmentIncomeReportRow[]
}

// treatmentPayments is org-wide, and reports.treatmentIncome.view's role
// list (super_admin, finance_admin, general_manager) holds no branch-locked
// role — unlike buildSalesReport, there is no isBranchLocked enforcement
// here. branchIdParam is a voluntary filter any viewer may apply, never a
// role-derived restriction.
export async function buildTreatmentIncomeReport(
  startParam: string | null,
  endParam: string | null,
  branchIdParam: string | null
): Promise<TreatmentIncomeReport> {
  const parsed = parseRange(startParam, endParam)
  if (parsed === null || parsed === 'invalid-date') {
    throw new ReportValidationError('startDate and endDate must be valid dates')
  }
  if (parsed === 'invalid-order') {
    throw new ReportValidationError('endDate must be on or after startDate')
  }
  const { start, end } = parsed

  const db = getAdminFirestore()
  let query: FirebaseFirestore.Query = db
    .collection('treatmentPayments')
    .where('createdAt', '>=', start)
    .where('createdAt', '<=', end)
  if (branchIdParam) {
    query = query.where('branchId', '==', branchIdParam)
  }
  const snap = await query.get()
  const payments = snap.docs.map((d) => ({ id: d.id, data: d.data() as TreatmentPayment }))

  const uniqueCustomerIds = Array.from(new Set(payments.map((p) => p.data.customerId)))
  const customerDocs = await Promise.all(uniqueCustomerIds.map((cid) => db.collection('customers').doc(cid).get()))
  const customerNames: Record<string, string> = {}
  uniqueCustomerIds.forEach((cid, i) => {
    customerNames[cid] = (customerDocs[i].data()?.name as string | undefined) ?? cid
  })

  const branchesSnap = await db.collection('branches').get()
  const branchNameById = new Map(branchesSnap.docs.map((d) => [d.id, d.data().name as string]))

  let totalIncome = 0
  const byBranch = new Map<string, { amount: number; count: number }>()
  const rows: TreatmentIncomeReportRow[] = payments
    .map(({ id, data }) => {
      totalIncome += data.amount
      const branchEntry = byBranch.get(data.branchId) ?? { amount: 0, count: 0 }
      branchEntry.amount += data.amount
      branchEntry.count += 1
      byBranch.set(data.branchId, branchEntry)
      return {
        id,
        customerId: data.customerId,
        customerName: customerNames[data.customerId] ?? data.customerId,
        amount: data.amount,
        method: data.method,
        createdAt: data.createdAt.toDate().toISOString(),
      }
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

  const byBranchArray = Array.from(byBranch.entries()).map(([branchId, entry]) => ({
    branchId,
    branchName: branchNameById.get(branchId) ?? branchId,
    amount: entry.amount,
    count: entry.count,
  }))

  return {
    range: { start: start.toISOString(), end: end.toISOString() },
    totalIncome,
    paymentCount: payments.length,
    byBranch: byBranchArray,
    payments: rows,
  }
}
