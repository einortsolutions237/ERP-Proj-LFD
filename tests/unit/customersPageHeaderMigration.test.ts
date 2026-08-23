import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Customers page adopts PageHeader (Phase 46.1, Δ3)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'customers', 'page.tsx'),
    'utf8'
  )

  it('imports and renders PageHeader instead of a raw <h1>', () => {
    expect(content).toContain("import PageHeader from '@/components/ui/PageHeader'")
    expect(content).toContain('<PageHeader')
    expect(content).not.toMatch(/<h1\b/)
  })

  it('styles the Add customer action with buttonVariants, matching the dashboard page pattern', () => {
    expect(content).toContain("import { buttonVariants } from '@/components/ui/Button'")
    expect(content).toContain('buttonVariants()')
  })

  it('still gates the Add customer action on crm.customer.create', () => {
    expect(content).toContain("hasEffectiveCapability(user, 'crm.customer.create')")
  })
})
