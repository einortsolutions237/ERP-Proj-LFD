import { describe, it, expect } from 'vitest'
import { ROLE_CAPABILITIES, CAPABILITY_MODULE, hasCapability } from '@/lib/auth/permissions'

describe('Treatment payment plan capabilities', () => {
  it('clinical.treatmentPlan.manage is exactly super_admin, doctor, cashier', () => {
    expect(ROLE_CAPABILITIES['clinical.treatmentPlan.manage'].sort()).toEqual(
      ['super_admin', 'doctor', 'cashier'].sort()
    )
  })

  it('clinical.treatmentPayment.record is exactly super_admin, cashier — not doctor', () => {
    expect(ROLE_CAPABILITIES['clinical.treatmentPayment.record'].sort()).toEqual(
      ['super_admin', 'cashier'].sort()
    )
    expect(hasCapability('doctor', 'clinical.treatmentPayment.record')).toBe(false)
  })

  it('clinical.treatmentPlan.view adds medical_secretary and general_manager to the manage set', () => {
    expect(ROLE_CAPABILITIES['clinical.treatmentPlan.view'].sort()).toEqual(
      ['super_admin', 'doctor', 'cashier', 'medical_secretary', 'general_manager'].sort()
    )
  })

  it('reports.treatmentIncome.view is exactly super_admin, finance_admin, general_manager — not cashier', () => {
    expect(ROLE_CAPABILITIES['reports.treatmentIncome.view'].sort()).toEqual(
      ['super_admin', 'finance_admin', 'general_manager'].sort()
    )
    expect(hasCapability('cashier', 'reports.treatmentIncome.view')).toBe(false)
  })

  it('all four capabilities are registered in CAPABILITY_MODULE', () => {
    expect(CAPABILITY_MODULE['clinical.treatmentPlan.manage']).toBe('clinical')
    expect(CAPABILITY_MODULE['clinical.treatmentPayment.record']).toBe('clinical')
    expect(CAPABILITY_MODULE['clinical.treatmentPlan.view']).toBe('clinical')
    expect(CAPABILITY_MODULE['reports.treatmentIncome.view']).toBe('reporting')
  })
})
