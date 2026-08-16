import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('BranchSwitcher two-line treatment (Phase 46, D-7)', () => {
  it('no longer caps the branch name at max-w-[10rem] on a single line', () => {
    const content = readFileSync(
      join(__dirname, '..', '..', 'src', 'components', 'layout', 'BranchSwitcher.tsx'),
      'utf8'
    )
    expect(content).not.toContain('max-w-[10rem] truncate')
  })
})
