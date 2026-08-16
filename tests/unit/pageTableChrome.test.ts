import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 46, D-17: these eleven page-level tables were never migrated onto the
// DataTable primitive during Phase 45 (whose scope was literally "the 18 table
// *components*" — tables rendered inline in a page file were out of scope).
// This test locks in that the migration actually happened and can't silently
// regress if a future page edit reintroduces the raw chrome.
const MIGRATED_FILES = [
  'src/app/(dashboard)/reports/sales/page.tsx',
  'src/app/(dashboard)/reports/pnl/page.tsx',
  'src/app/(dashboard)/reports/inventory/page.tsx',
  'src/app/(dashboard)/expenses/page.tsx',
  'src/app/(dashboard)/payroll/page.tsx',
  'src/app/(dashboard)/leave/page.tsx',
  'src/app/(dashboard)/leave/review/page.tsx',
  'src/app/(dashboard)/attendance/page.tsx',
  'src/app/(dashboard)/seminars/page.tsx',
  'src/app/(dashboard)/lab-orders/pending/page.tsx',
  'src/app/(dashboard)/customers/[id]/page.tsx',
]

function readSrcFile(relPath: string): string {
  return readFileSync(join(__dirname, '..', '..', relPath), 'utf8')
}

describe('page-level table chrome migration (Phase 46, D-17)', () => {
  for (const file of MIGRATED_FILES) {
    it(`${file} no longer uses raw bg-mist/40 table chrome`, () => {
      const content = readSrcFile(file)
      expect(content).not.toContain('bg-mist/40')
    })

    it(`${file} imports the DataTable primitive`, () => {
      const content = readSrcFile(file)
      expect(content).toMatch(/from ['"]@\/components\/ui\/DataTable['"]/)
    })
  }
})
