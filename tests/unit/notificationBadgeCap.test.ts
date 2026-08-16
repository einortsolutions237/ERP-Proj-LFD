import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('NotificationBell badge cap (Phase 46, D-8)', () => {
  it('caps the displayed count at 9+ instead of rendering the raw number unbounded', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'notifications', 'NotificationBell.tsx'),
      'utf8'
    )
    // Assert the exact ternary expression to catch boundary-logic regressions
    // (e.g. > 8, < 10, >= 10 would all fail to match this exact string)
    expect(content).toContain("unreadCount > 9 ? '9+' : unreadCount")
  })
})
