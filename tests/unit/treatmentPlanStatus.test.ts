import { describe, it, expect } from 'vitest'
import { getTreatmentPlanStatus } from '@/lib/clinical/treatmentPlanStatus'

describe('getTreatmentPlanStatus', () => {
  it('reports no due dates and nothing overdue when no payment has been made yet', () => {
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 0, firstPaymentAt: null })
    expect(result.installments).toHaveLength(3)
    for (const installment of result.installments) {
      expect(installment.dueDate).toBeNull()
      expect(installment.overdue).toBe(false)
      expect(installment.met).toBe(false)
    }
    expect(result.balanceRemaining).toBe(400000)
  })

  it('the 400k example: a 100k payment does not complete the 200k first installment', () => {
    const firstPaymentAt = new Date('2026-01-01T00:00:00.000Z')
    const now = new Date('2026-01-08T00:00:00.000Z') // 1 week in, well before the 4-week deadline
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 100000, firstPaymentAt }, now)
    expect(result.installments[0].targetAmount).toBe(200000)
    expect(result.installments[0].met).toBe(false)
    expect(result.installments[0].overdue).toBe(false)
    expect(result.balanceRemaining).toBe(300000)
  })

  it('a combined 250k payment satisfies installment 1 (50%) but not installment 2 (85%)', () => {
    const firstPaymentAt = new Date('2026-01-01T00:00:00.000Z')
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 250000, firstPaymentAt })
    expect(result.installments[0].targetAmount).toBe(200000)
    expect(result.installments[0].met).toBe(true)
    expect(result.installments[1].targetAmount).toBe(340000)
    expect(result.installments[1].met).toBe(false)
  })

  it('flags installment 1 as overdue once week 4 has passed with it still unmet', () => {
    const firstPaymentAt = new Date('2026-01-01T00:00:00.000Z')
    const now = new Date('2026-02-01T00:00:00.000Z') // more than 4 weeks later
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 100000, firstPaymentAt }, now)
    expect(result.installments[0].overdue).toBe(true)
  })

  it('never flags a met installment as overdue even after its due date has passed', () => {
    const firstPaymentAt = new Date('2026-01-01T00:00:00.000Z')
    const now = new Date('2026-02-01T00:00:00.000Z')
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 400000, firstPaymentAt }, now)
    for (const installment of result.installments) {
      expect(installment.met).toBe(true)
      expect(installment.overdue).toBe(false)
    }
    expect(result.balanceRemaining).toBe(0)
  })

  it('due dates land at +4, +6, and +8 weeks from firstPaymentAt', () => {
    const firstPaymentAt = new Date('2026-01-01T00:00:00.000Z')
    const result = getTreatmentPlanStatus({ totalCost: 400000, amountPaid: 0, firstPaymentAt })
    expect(result.installments[0].dueDate).toBe(new Date('2026-01-29T00:00:00.000Z').toISOString())
    expect(result.installments[1].dueDate).toBe(new Date('2026-02-12T00:00:00.000Z').toISOString())
    expect(result.installments[2].dueDate).toBe(new Date('2026-02-26T00:00:00.000Z').toISOString())
  })
})
