import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('NavShell main content area uses the finer responsive padding scale', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'components', 'layout', 'NavShell.tsx'),
    'utf8'
  )

  it('steps padding across four breakpoints instead of two', () => {
    expect(content).not.toContain('bg-paper p-4 md:p-6 print')
    expect(content).toContain('p-3 sm:p-4 md:p-6 lg:p-8')
  })
})
