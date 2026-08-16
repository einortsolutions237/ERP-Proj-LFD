import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('DemoViewDropdown restyle (Phase 46, D-12)', () => {
  it('no longer renders a bare unstyled <select> in the header', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'DemoViewControls.tsx'),
      'utf8'
    )
    expect(content).not.toContain('<select')
  })
})
