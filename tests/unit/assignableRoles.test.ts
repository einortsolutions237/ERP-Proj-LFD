import { describe, it, expect } from 'vitest'
import { ASSIGNABLE_ROLES, canAssignRole, ROLES } from '@/lib/auth/permissions'

describe('ASSIGNABLE_ROLES / canAssignRole (C-1)', () => {
  it('has an entry for every role (Record completeness)', () => {
    for (const role of ROLES) {
      expect(ASSIGNABLE_ROLES[role]).toBeDefined()
      expect(Array.isArray(ASSIGNABLE_ROLES[role])).toBe(true)
    }
  })

  it('never lists super_admin as an assignable target for anyone', () => {
    for (const role of ROLES) {
      expect(ASSIGNABLE_ROLES[role]).not.toContain('super_admin')
    }
  })

  it('super_admin may assign every non-super_admin role', () => {
    for (const role of ROLES) {
      if (role === 'super_admin') continue
      expect(canAssignRole('super_admin', role)).toBe(true)
    }
    expect(canAssignRole('super_admin', 'super_admin')).toBe(false)
  })

  it('blocks the audit escalation paths: hr_admin/admin cannot assign general_manager, doctor, or finance_admin', () => {
    for (const actor of ['hr_admin', 'admin'] as const) {
      expect(canAssignRole(actor, 'general_manager')).toBe(false)
      expect(canAssignRole(actor, 'doctor')).toBe(false)
      expect(canAssignRole(actor, 'finance_admin')).toBe(false)
      expect(canAssignRole(actor, 'admin')).toBe(false)
      expect(canAssignRole(actor, 'hr_admin')).toBe(false)
    }
  })

  it('general_manager cannot assign account-administration or oversight roles', () => {
    for (const target of ['admin', 'hr_admin', 'it_admin', 'general_manager'] as const) {
      expect(canAssignRole('general_manager', target)).toBe(false)
    }
    expect(canAssignRole('general_manager', 'branch_manager')).toBe(true)
    expect(canAssignRole('general_manager', 'doctor')).toBe(true)
  })

  it('operational and specialist roles can assign no one (fail-closed under overrides)', () => {
    for (const actor of ['branch_manager', 'finance_admin', 'it_admin', 'cashier', 'doctor', 'medical_secretary', 'protocol', 'inventory_manager', 'nurse', 'lab_staff'] as const) {
      expect(ASSIGNABLE_ROLES[actor]).toEqual([])
      expect(canAssignRole(actor, 'cashier')).toBe(false)
    }
  })
})
