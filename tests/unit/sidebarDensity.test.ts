import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Sidebar logo + density (Phase 46, D-10, D-11)', () => {
  it('renders the LFD wordmark instead of a bare "Menu" caption', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'Sidebar.tsx'),
      'utf8'
    )
    expect(content).not.toContain('>Menu</span>')
    expect(content).toContain('LFD Services')
  })

  it('nav rows use the responsive touch-then-tighten density pattern, not a flat h-9', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'Sidebar.tsx'),
      'utf8'
    )
    expect(content).not.toMatch(/linkBase\s*=\s*\n?\s*'[^']*\bh-9\b/)
    expect(content).toContain('md:min-h-0')
  })
})
