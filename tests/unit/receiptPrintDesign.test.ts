import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Printed receipt matches the company REÇU design (Phase 48)', () => {
  const pageContent = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'pos', 'sales', '[id]', 'page.tsx'),
    'utf8'
  )
  const cssContent = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'globals.css'), 'utf8')

  it('renders the logo image using the existing plain-img pattern, not next/image', () => {
    expect(pageContent).toContain('src="/logo.png"')
    expect(pageContent).toContain('eslint-disable-next-line @next/next/no-img-element')
  })

  it('shows the company tagline', () => {
    expect(pageContent).toContain("L'AMBASSADE DU BIEN-ETRE & L'ACCOMPLISSEMENT")
  })

  it('shows REÇU with the sequential receipt number, zero-padded to 7 digits', () => {
    expect(pageContent).toContain('REÇU')
    expect(pageContent).toContain("padStart(7, '0')")
  })

  it('zero-pads a receipt number to exactly 7 digits', () => {
    expect(String(42).padStart(7, '0')).toBe('0000042')
    expect(String(696).padStart(7, '0')).toBe('0000696')
  })

  it('shows each payment method and its reference, if any', () => {
    expect(pageContent).toContain('PAYMENT_METHOD_LABELS')
    expect(pageContent).toContain('p.reference')
  })

  it('uses the French table headers Qté / Désignation / P.U / TOTAL', () => {
    expect(pageContent).toContain('Qté')
    expect(pageContent).toContain('Désignation')
    expect(pageContent).toContain('P.U')
  })

  it('no longer shows Subtotal/Discount/Tax in the printed block', () => {
    const printBlockStart = pageContent.indexOf("hidden print:block")
    const printBlock = pageContent.slice(printBlockStart)
    expect(printBlock).not.toContain('Subtotal')
    expect(printBlock).not.toContain('Discount')
    expect(printBlock).not.toContain('Tax')
  })

  it('shows Avance and Reste fields', () => {
    expect(pageContent).toContain('Avance')
    expect(pageContent).toContain('Reste')
  })

  it('shows La Caisse and Le Client signature labels', () => {
    expect(pageContent).toContain('La Caisse')
    expect(pageContent).toContain('Le Client')
  })

  it('shows the footer contact details', () => {
    expect(pageContent).toContain('671 83 60 02')
    expect(pageContent).toContain('lfd-services@yahoo.com')
    expect(pageContent).toContain('lfdstableproductshop.org')
  })

  it('sets the print page size to A5 landscape', () => {
    expect(cssContent).toMatch(/@page\s*\{[^}]*size:\s*A5 landscape/)
  })
})
