import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('TreatmentPlanSection', () => {
  const content = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'clinical', 'TreatmentPlanSection.tsx'), 'utf8')

  it('gates the create-plan action behind canManage and the record-payment action behind canRecordPayment', () => {
    expect(content).toContain('canManage &&')
    expect(content).toContain('canRecordPayment &&')
  })

  it('only offers Edit cost / Record payment actions while the plan is active', () => {
    expect(content).toContain("plan.status === 'active' &&")
  })

  it('refreshes the page via router.refresh() after a successful action, the same self-contained pattern as ClinicalSection', () => {
    expect(content).toContain('useRouter')
    expect(content).toContain('useTransition')
    expect(content).toContain('router.refresh()')
  })

  it('renders each installment with its met/overdue status', () => {
    expect(content).toContain('installment.met')
    expect(content).toContain('installment.overdue')
  })
})
