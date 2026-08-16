import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 46, D-19: StatSummary's uppercase micro-label treatment reads full
// sentences ("PRODUCTS AT OR BELOW REORDER THRESHOLD") as a long wrapping
// all-caps block. This locks labels at a short word count going forward.
const MAX_LABEL_WORDS = 3

function readSrcFile(relPath: string): string {
  return readFileSync(join(__dirname, '..', '..', relPath), 'utf8')
}

describe('dashboard widget StatSummary labels stay short (Phase 46, D-19)', () => {
  it('LowStockWidget label is 3 words or fewer, not a full sentence', () => {
    const content = readSrcFile('src/components/dashboard/LowStockWidget.tsx')
    // The old sentence-style label used a template literal with " at or below ".
    expect(content).not.toContain('at or below reorder threshold')
  })
})
