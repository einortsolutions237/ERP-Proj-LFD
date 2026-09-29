import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('Staff create + edit forms link a staff member to a real Branch', () => {
  const formContent = readFileSync(
    join(__dirname, '..', '..', 'src', 'components', 'staff', 'StaffForm.tsx'),
    'utf8'
  )
  const newPageContent = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'staff', 'new', 'page.tsx'),
    'utf8'
  )
  const editPageContent = readFileSync(
    join(__dirname, '..', '..', 'src', 'app', '(dashboard)', 'staff', '[staffId]', 'page.tsx'),
    'utf8'
  )

  it('the create-staff page fetches real branches and passes them to the form', () => {
    expect(newPageContent).toContain("getAdminFirestore().collection('branches')")
    expect(newPageContent).toContain('<StaffForm mode="create" branches={branches} />')
  })

  it('the edit-staff page also fetches branches and passes the existing branchId as initial', () => {
    expect(editPageContent).toContain("getAdminFirestore().collection('branches')")
    expect(editPageContent).toContain('branchId: data.branchId')
    expect(editPageContent).toContain('branches={branches}')
  })

  it('the form renders a Branch select, populated from the branches prop', () => {
    expect(formContent).toContain('id="staff-branch"')
    expect(formContent).toMatch(/branches\.map\(\(b\) => \(/)
  })

  it('the Branch field is not gated to create-only — it also renders on edit', () => {
    expect(formContent).not.toMatch(/mode === 'create' &&\s*\(\s*<FormSection>\s*<div>\s*<label htmlFor="staff-branch"/)
  })

  it('the branch state initializes from the existing value on edit, or the first branch on create', () => {
    expect(formContent).toContain("useState(initial?.branchId ?? branches?.[0]?.id ?? '')")
  })

  it('the submitted payload always includes branchId (server no-ops if unchanged)', () => {
    expect(formContent).toContain('branchId,')
    expect(formContent).not.toContain("branchId: mode === 'create' ? branchId : undefined")
  })

  it('handles the zero-branches case without crashing (disabled placeholder, not a broken select)', () => {
    expect(formContent).toContain('No branches exist yet — create one first')
  })
})
