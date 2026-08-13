import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const repoRoot = resolve(__dirname, '../..')
const rules = readFileSync(resolve(repoRoot, 'firestore.rules'), 'utf8')
const clientSrc = readFileSync(resolve(repoRoot, 'src/lib/firebase/client.ts'), 'utf8')

// Extract a single `match /coll/{...} { ... }` block body from the rules text.
function matchBlock(source: string, collection: string): string {
  const start = source.indexOf(`match /${collection}/`)
  if (start === -1) throw new Error(`no match block for ${collection}`)
  // Find path parameter brace
  const pathOpen = source.indexOf('{', start)
  if (pathOpen === -1) throw new Error(`no path parameter for ${collection}`)
  // Skip to end of path parameter
  const pathClose = source.indexOf('}', pathOpen)
  if (pathClose === -1) throw new Error(`unclosed path parameter for ${collection}`)
  // Find the actual block opening brace (after path parameter)
  const open = source.indexOf('{', pathClose)
  if (open === -1) throw new Error(`no block for ${collection}`)
  let depth = 0
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}') {
      depth--
      if (depth === 0) return source.slice(open + 1, i)
    }
  }
  throw new Error(`unbalanced braces for ${collection}`)
}

describe('H-5: org-wide client reads are closed', () => {
  const MUST_BE_CLOSED = ['customers', 'products', 'services', 'suppliers', 'settings']

  for (const coll of MUST_BE_CLOSED) {
    it(`${coll} read rule is 'if false', not open to any authenticated client`, () => {
      const block = matchBlock(rules, coll)
      expect(block).toMatch(/allow read:\s*if false/)
      expect(block).not.toMatch(/allow read:\s*if request\.auth != null/)
    })
  }

  it('the client Firebase SDK no longer exposes getFirebaseDb (no client Firestore read path)', () => {
    expect(clientSrc).not.toContain('getFirebaseDb')
    expect(clientSrc).not.toMatch(/firebase\/firestore/)
  })
})

describe('M-1: saleIdempotency companion collection is fully closed', () => {
  it('saleIdempotency read AND write are both closed (Admin SDK only)', () => {
    const block = matchBlock(rules, 'saleIdempotency')
    // Combined `allow read, write: if false` closes both read and write.
    expect(block).toMatch(/allow read,\s*write:\s*if false/)
    // Defensive: no open form for either verb.
    expect(block).not.toMatch(/allow read[^;]*if request\.auth/)
    expect(block).not.toMatch(/allow write[^;]*if request\.auth/)
  })
})

describe('demo-access: config collection (target account map) is fully closed', () => {
  it('config read AND write are both closed (Admin SDK only)', () => {
    const block = matchBlock(rules, 'config')
    expect(block).toMatch(/allow read,\s*write:\s*if false/)
    expect(block).not.toMatch(/allow read[^;]*if request\.auth/)
    expect(block).not.toMatch(/allow write[^;]*if request\.auth/)
  })
})

describe('demo-access: demoSessions collection (active demo-view records) is fully closed', () => {
  it('demoSessions read AND write are both closed (Admin SDK only)', () => {
    const block = matchBlock(rules, 'demoSessions')
    expect(block).toMatch(/allow read,\s*write:\s*if false/)
    expect(block).not.toMatch(/allow read[^;]*if request\.auth/)
    expect(block).not.toMatch(/allow write[^;]*if request\.auth/)
  })
})
