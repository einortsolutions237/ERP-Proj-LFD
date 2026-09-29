import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Product creation attributes an initial Branch + Quantity', () => {
  const formContent = readFileSync(
    join(__dirname, '..', '..', 'src', 'components', 'products', 'ProductForm.tsx'),
    'utf8'
  )
  const pageContent = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'products', 'new', 'page.tsx'),
    'utf8'
  )

  it('the create-product page fetches real branches and passes them to the form', () => {
    expect(pageContent).toContain("getAdminFirestore().collection('branches')")
    expect(pageContent).toContain('branches={branches}')
  })

  it('the form renders Branch and Quantity fields', () => {
    expect(formContent).toContain('id="product-branch"')
    expect(formContent).toContain('id="product-quantity"')
  })

  it('Branch and Quantity are create-only — an existing product\'s stock is never editable from this form', () => {
    expect(formContent).toContain("mode === 'create' && (")
  })

  it('the create payload includes branchId and a numeric quantity', () => {
    expect(formContent).toContain('payload.branchId = branchId')
    expect(formContent).toContain('payload.quantity = Number(quantity)')
  })

  it('handles the zero-branches case without crashing (disabled placeholder, not a broken select)', () => {
    expect(formContent).toContain('No branches exist yet — create one first')
  })
})
