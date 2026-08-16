import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('DashboardCard drops the tone wash (Phase 46, D-2)', () => {
  it('no longer applies styles.wash to the Card className', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'dashboard', 'DashboardCard.tsx'),
      'utf8'
    )
    expect(content).not.toContain('<Card className={styles.wash}>')
  })

  it('accepts an optional action prop', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'dashboard', 'DashboardCard.tsx'),
      'utf8'
    )
    expect(content).toMatch(/action\?:\s*React\.ReactNode/)
  })

  it('accepts an optional className passthrough, applied to the outer Card', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'dashboard', 'DashboardCard.tsx'),
      'utf8'
    )
    expect(content).toMatch(/className\?:\s*string/)
    expect(content).toContain('<Card className={className}>')
  })
})
