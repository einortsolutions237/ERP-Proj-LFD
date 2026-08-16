import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('NavShell identity dropdown (Phase 46, D-6)', () => {
  it('renders an avatar-style initial chip instead of a bare Sign out button in the header', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'NavShell.tsx'),
      'utf8'
    )
    expect(content).toContain('aria-label="Account menu"')
  })

  it('Sign out is inside the dropdown, not a permanently-visible header button', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'NavShell.tsx'),
      'utf8'
    )
    // The old markup rendered Sign out as a direct header child with this
    // exact className. Its presence there (outside any conditional dropdown
    // render) would mean the redesign didn't move it.
    const oldAlwaysVisibleSignOut =
      /<Button[^>]*onClick=\{handleLogout\}[^>]*className="min-h-11 shrink-0 rounded-lg px-3 text-sm hover:bg-marine hover:text-paper md:h-8 md:min-h-0"/
    expect(content).not.toMatch(oldAlwaysVisibleSignOut)
  })
})
