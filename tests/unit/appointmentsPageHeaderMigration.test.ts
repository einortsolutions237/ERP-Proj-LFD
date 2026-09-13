import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Appointments page adopts PageHeader (Phase 47)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'appointments', 'page.tsx'),
    'utf8'
  )

  it('imports and renders PageHeader instead of a raw <h1>', () => {
    expect(content).toContain("import PageHeader from '@/components/ui/PageHeader'")
    expect(content).toContain('<PageHeader')
    expect(content).not.toMatch(/<h1\b/)
  })

  it('styles the Book appointment action with buttonVariants, matching the Customers page pattern', () => {
    expect(content).toContain("import { buttonVariants } from '@/components/ui/Button'")
    expect(content).toContain('buttonVariants()')
  })

  it('moves the doctor filter form into the filters prop', () => {
    expect(content).toContain('filters={')
    expect(content).toContain('name="doctorUid"')
  })

  it('still guards on clinical.appointments.manage', () => {
    expect(content).toContain("requireCapability('clinical.appointments.manage')")
  })
})
