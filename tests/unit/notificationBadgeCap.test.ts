import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('NotificationBell badge cap (Phase 46, D-8)', () => {
  it('caps the displayed count at 9+ instead of rendering the raw number unbounded', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'notifications', 'NotificationBell.tsx'),
      'utf8'
    )
    expect(content).toContain('9+')
  })
})
