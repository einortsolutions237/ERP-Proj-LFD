import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

describe('Sidebar wordmark uses the real LFD Services logo image, self-hosted', () => {
  const content = readFileSync(
    join(__dirname, '..', '..', 'src', 'components', 'layout', 'Sidebar.tsx'),
    'utf8'
  )

  it('renders an <img> pointing at the local self-hosted logo, not the text monogram', () => {
    expect(content).toContain('src="/logo.png"')
    expect(content).not.toContain('>LFD</span>')
  })

  it('never hotlinks an external image host (Phase 45/46.1 standing constraint)', () => {
    expect(content).not.toContain('firebasestorage')
    expect(content).not.toMatch(/src=["']https?:\/\//)
  })

  it('the self-hosted logo asset exists in public/', () => {
    expect(existsSync(join(__dirname, '..', '..', 'public', 'logo.png'))).toBe(true)
  })
})
