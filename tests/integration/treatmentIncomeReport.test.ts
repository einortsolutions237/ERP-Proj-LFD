import { describe, it, expect, beforeAll } from 'vitest'
import { buildTreatmentIncomeReport, ReportValidationError } from '@/lib/reports/treatmentIncome'
import { resetEmulator, seedBranch, seedCustomer, seedTreatmentPlan, seedTreatmentPayment } from '../setup/fixtures'

describe('buildTreatmentIncomeReport', () => {
  let branchAId: string
  let branchBId: string
  let customerId: string

  beforeAll(async () => {
    await resetEmulator()
    branchAId = (await seedBranch('Income Branch A')).id
    branchBId = (await seedBranch('Income Branch B')).id
    customerId = (await seedCustomer({ name: 'Income Patient', phone: '555-0500' })).id
    const planA = await seedTreatmentPlan({ customerId, branchId: branchAId, totalCost: 400000 })
    const planB = await seedTreatmentPlan({ customerId, branchId: branchBId, totalCost: 200000 })
    await seedTreatmentPayment({ planId: planA.id, customerId, branchId: branchAId, amount: 150000, method: 'cash' })
    await seedTreatmentPayment({ planId: planA.id, customerId, branchId: branchAId, amount: 50000, method: 'mtn_momo' })
    await seedTreatmentPayment({ planId: planB.id, customerId, branchId: branchBId, amount: 200000, method: 'orange_money' })
  })

  it('totals income and payment count across all branches by default', async () => {
    const report = await buildTreatmentIncomeReport(null, null, null)
    expect(report.totalIncome).toBe(400000)
    expect(report.paymentCount).toBe(3)
    expect(report.payments).toHaveLength(3)
  })

  it('breaks down income by branch', async () => {
    const report = await buildTreatmentIncomeReport(null, null, null)
    const branchA = report.byBranch.find((b) => b.branchId === branchAId)!
    const branchB = report.byBranch.find((b) => b.branchId === branchBId)!
    expect(branchA.amount).toBe(200000)
    expect(branchA.count).toBe(2)
    expect(branchB.amount).toBe(200000)
    expect(branchB.count).toBe(1)
  })

  it('an optional branchId filter narrows the report to one branch', async () => {
    const report = await buildTreatmentIncomeReport(null, null, branchAId)
    expect(report.totalIncome).toBe(200000)
    expect(report.paymentCount).toBe(2)
  })

  it('resolves customerName for each payment row', async () => {
    const report = await buildTreatmentIncomeReport(null, null, null)
    expect(report.payments.every((p) => p.customerName === 'Income Patient')).toBe(true)
  })

  it('throws ReportValidationError for a backwards date range', async () => {
    await expect(buildTreatmentIncomeReport('2026-02-01', '2026-01-01', null)).rejects.toThrow(ReportValidationError)
  })

  it('throws ReportValidationError for a lone start/end param', async () => {
    await expect(buildTreatmentIncomeReport('2026-01-01', null, null)).rejects.toThrow(ReportValidationError)
  })
})
