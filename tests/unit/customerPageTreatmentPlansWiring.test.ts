// tests/unit/customerPageTreatmentPlansWiring.test.ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Customer detail page wires in TreatmentPlanSection', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'customers', '[id]', 'page.tsx'),
    'utf8'
  )

  it('imports getTreatmentPlans and TreatmentPlanSection', () => {
    expect(content).toContain("import { getTreatmentPlans } from '@/lib/clinical/getTreatmentPlans'")
    expect(content).toContain("import TreatmentPlanSection from '@/components/clinical/TreatmentPlanSection'")
  })

  it('computes the three new capability booleans via hasEffectiveCapability', () => {
    expect(content).toContain("hasEffectiveCapability(user, 'clinical.treatmentPlan.view')")
    expect(content).toContain("hasEffectiveCapability(user, 'clinical.treatmentPlan.manage')")
    expect(content).toContain("hasEffectiveCapability(user, 'clinical.treatmentPayment.record')")
  })

  it('only fetches plans when the viewer can view them', () => {
    expect(content).toContain('canViewTreatmentPlans ? await getTreatmentPlans(id, user) : []')
  })

  it('renders TreatmentPlanSection gated by canViewTreatmentPlans', () => {
    expect(content).toContain('{canViewTreatmentPlans && (')
    expect(content).toContain('<TreatmentPlanSection')
  })
})
