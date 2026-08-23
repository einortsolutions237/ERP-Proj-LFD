import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('CustomerTable adopts shared primitives (Phase 46.1, Δ1/Δ2)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'components', 'customers', 'CustomerTable.tsx'),
    'utf8'
  )

  it('no longer hardcodes rounded-2xl (uses the --radius-card token instead, matching every other Card-based surface)', () => {
    expect(content).not.toContain('rounded-2xl')
    expect(content).toContain('rounded-[var(--radius-card)]')
  })

  it('imports and uses the shared Input primitive instead of a raw <input>', () => {
    expect(content).toContain("import Input from '@/components/ui/Input'")
    expect(content).not.toMatch(/<input\b/)
    expect(content).toContain('<Input')
  })
})
