import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('CheckoutForm tender chips use real brand colors for MTN/Orange (cash unchanged)', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'components', 'pos', 'CheckoutForm.tsx'),
    'utf8'
  )

  it('cash stays on the neutral mist chip', () => {
    expect(content).toContain("cash: 'bg-mist text-ink'")
  })

  it('MTN MoMo uses the mtn token, not brass', () => {
    expect(content).toContain("mtn_momo: 'bg-mtn/10 text-ink border border-mtn/30'")
    expect(content).toContain("mtn_momo: 'text-mtn'")
    expect(content).not.toContain("mtn_momo: 'bg-brass/5 text-ink border border-brass/30'")
    expect(content).not.toContain("mtn_momo: 'text-brass'")
  })

  it('Orange Money uses the orange token, not info', () => {
    expect(content).toContain("orange_money: 'bg-orange/10 text-ink border border-orange/30'")
    expect(content).toContain("orange_money: 'text-orange'")
    expect(content).not.toContain("orange_money: 'bg-info/5 text-ink border border-info/30'")
    expect(content).not.toContain("orange_money: 'text-info'")
  })
})
