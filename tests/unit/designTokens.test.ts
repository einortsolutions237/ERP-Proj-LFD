import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

function readGlobalsCss(): string {
  return readFileSync(join(__dirname, '..', '..', 'src', 'app', 'globals.css'), 'utf8')
}

describe('Phase 38.1 design tokens exist in globals.css', () => {
  const css = readGlobalsCss()
  const expectedTokens = ['--radius-card', '--radius-control', '--radius-badge', '--shadow-card', '--shadow-card-hover', '--shadow-popover']

  for (const token of expectedTokens) {
    it(`defines ${token}`, () => {
      const re = new RegExp(`${token}:\\s*\\S+`)
      expect(css).toMatch(re)
    })
  }
})

describe('Phase 45 -light badge family exists in globals.css', () => {
  const css = readGlobalsCss()
  const tones = ['success', 'danger', 'warning', 'info', 'marine', 'brass']

  for (const tone of tones) {
    it(`defines --color-${tone}-light and its -foreground pair`, () => {
      expect(css).toMatch(new RegExp(`--color-${tone}-light:\\s*#[0-9a-fA-F]{6}`))
      expect(css).toMatch(new RegExp(`--color-${tone}-light-foreground:\\s*#[0-9a-fA-F]{6}`))
    })
  }
})
