import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('TreatmentPlanForm (create a treatment plan)', () => {
  const content = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'clinical', 'TreatmentPlanForm.tsx'), 'utf8')

  it('renders the total cost field and posts to /api/treatment-plans', () => {
    expect(content).toContain('id="treatment-plan-total-cost"')
    expect(content).toContain("fetch('/api/treatment-plans'")
    expect(content).toContain('totalCost: Number(totalCost)')
  })

  it('sends the optional treatmentId as null when not selected', () => {
    expect(content).toContain('treatmentId: treatmentId || null')
  })
})

describe('TreatmentPlanPaymentForm (record a payment)', () => {
  const content = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'clinical', 'TreatmentPlanPaymentForm.tsx'), 'utf8')

  it('renders amount and method fields and posts to the payments sub-route', () => {
    expect(content).toContain('id="treatment-payment-amount"')
    expect(content).toContain('id="treatment-payment-method"')
    expect(content).toContain('/api/treatment-plans/${planId}/payments')
  })

  it('offers all three payment methods matching SalePayment.method', () => {
    expect(content).toContain("'cash'")
    expect(content).toContain("'mtn_momo'")
    expect(content).toContain("'orange_money'")
  })
})
