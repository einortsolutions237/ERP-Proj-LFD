# Phase 43 — Pre-Production Blockers (C-1, H-5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the two remaining pre-production security blockers from the phase-41-baseline audit that Phase 42 did not already fix — C-1 (privilege escalation via unrestricted role assignment) and H-5 (org-wide client-readable `customers`/products/services/suppliers/settings).

**Architecture:** C-1 adds a hardcoded role-identity authority map (`ASSIGNABLE_ROLES`) + `canAssignRole()` helper to `permissions.ts`, enforced in both `POST /api/staff` and `PATCH /api/staff/[staffId]`, plus a self-role-edit block. This is deliberately a role-literal check, **not** a capability check — the same load-bearing convention CLAUDE.md's Phase 39 section says the staff routes' role guards must keep, so a Phase 39 override can never re-open the escalation. H-5 closes five Firestore read rules to `if false` and deletes the unused `getFirebaseDb()` client-SDK export so no client Firestore read path exists to protect.

**Tech Stack:** Next.js App Router route handlers (Node runtime, Admin SDK), Firestore security rules, Vitest against the Firestore emulator (Admin-SDK bypass via `firebase.testing.json`/`firestore.test.rules`), the existing `tests/setup/{mockSession,fixtures}` harness.

## Global Constraints

- **Renumbering context:** this is Phase **43**, not 42. The audit ran at `phase-41-baseline` (2026-08-06) before Phase 42 (Security Remediation) shipped. Phase 42 already closed the audit's C-2, C-3, H-1, H-2, and H-4. Phase 43 = C-1 + H-5 only.
- **No transaction paths are touched** by this phase (staff routes are not sales/stock transactions; rules and client.ts are not transactional). The Opus-tier-review standing constraint (TD-2 precedent) therefore does **not** apply to Phase 43. It applies to Phase 44 (H-3, M-1, M-10).
- **Role guards stay role-literal, never capability checks.** `canAssignRole` keys on `user.role` (role identity), matching the existing `body.role === 'super_admin'` literal guards. Per CLAUDE.md's Phase 39 escalation-boundary note, refactoring these into capability checks is exactly the change that would re-open C-1 through an override — do not do it.
- **Add a regression test for every finding fixed** (project standing rule). C-1 → unit + integration tests; H-5 → a dependency-free rules-closure assertion test.
- **Verify with `npx tsc --noEmit`, `npx eslint .`, and `npm test`.** Do **not** run `npm run build` as a gate — it fails on Google-Fonts fetch at build time (audit finding L-3, environmental, out of scope for Phase 43). `npm test` requires the JRE on PATH for the Firestore emulator (see the completion reports' `export PATH=...jdk...` pattern).
- **Do not touch customer *deletion*** (TD-3's soft-delete/archive decision stays deferred). H-5 changes only the customers *read* rule; it does not go near `DELETE /api/customers/[id]`. No TD-3 line is triggered by this phase.
- **super_admin assignment stays blocked separately and unconditionally** in both routes (the existing `body.role === 'super_admin'` guards) — `super_admin` never appears as an assignable target in `ASSIGNABLE_ROLES`, but the explicit guards remain as defense-in-depth and for their specific error message.

## ⚠️ Design decision to confirm at go-ahead: the `ASSIGNABLE_ROLES` map contents

The chosen mechanism is an explicit `assignableRoles` map (your decision). Its **membership** is a business-authority policy, proposed below for your approval — this is the single most important review item. Because `POST /api/staff` returns the new account's temp password to its creator, "assign role R" effectively means "the assigner can sign in and gain R's capabilities," so the map must prevent an assigner escalating past their own ceiling (the clinical-read wall, financial authoring, audit/settings, account provisioning) or minting an oversight peer/higher.

**Proposed default (v1):**

| Assigner | May assign | Rationale |
|---|---|---|
| `super_admin` | all 13 non-super_admin roles | Has every capability; no escalation possible. |
| `general_manager` | branch_manager, finance_admin, cashier, inventory_manager, doctor, medical_secretary, protocol, nurse, lab_staff | Runs the company and is already inside the clinical-read wall. Excludes account-administration roles (`admin`, `hr_admin`, `it_admin` — would grant settings/auditLog/provisioning GM lacks) and oversight peer/higher (`super_admin`, `general_manager`). |
| `admin` | it_admin, cashier, inventory_manager | Phase-17-narrowed system/access admin. `it_admin` grants only settings/auditLog `admin` already holds. No clinical (wall), no finance, no oversight, no self/hr peer. |
| `hr_admin` | branch_manager, cashier, inventory_manager | HR onboarding of the operational workforce. No clinical (wall), no `it_admin` (would gain settings/auditLog), no finance, no oversight/admin/self. |
| every other role | (none) | Fail-closed: if a role is ever granted `admin.staff.create`/`.edit` via a Phase 39 override, it can still assign no one. |

**Three judgment calls to confirm or overturn:**
1. **GM & authoring roles (recommended: allow).** The table lets GM assign clinical-authoring (doctor/nurse/lab_staff) and `finance_admin`, meaning GM could gain those authoring capabilities by impersonation. Accepted because GM is the top business-operations authority, already inside the clinical-read wall, and every action is audited. *Stricter alternative:* drop those, leaving GM able to assign only branch_manager/cashier/inventory_manager.
2. **admin/hr_admin reach (recommended: minimal, as shown).** Both are held to operational/technical roles only. Confirm you don't want either to provision clinical or finance roles (the C-1 escalation the audit specifically names).
3. **GM minting `hr_admin` (recommended: no, as shown excluded).** Account-provisioning admins are super_admin's to mint.

Everything below implements the v1 table. If you change memberships at go-ahead, only Task 1's map literal and the affected assertions in Tasks 1–3 change.

---

## File Structure

- `src/lib/auth/permissions.ts` — **Modify.** Add `ASSIGNABLE_ROLES: Record<RoleId, RoleId[]>` and `canAssignRole(actor, target)`. Sits beside the existing `BRANCH_LOCKED_ROLES`/`isBranchLocked` role-identity helpers.
- `src/app/api/staff/route.ts` — **Modify.** Add the `canAssignRole` guard to `POST`.
- `src/app/api/staff/[staffId]/route.ts` — **Modify.** Add the self-role-edit block and the `canAssignRole` guard to `PATCH`.
- `firestore.rules` — **Modify.** Close `customers`/`products`/`services`/`suppliers`/`settings` reads to `if false`.
- `src/lib/firebase/client.ts` — **Modify.** Delete the unused `getFirebaseDb()` export.
- `tests/unit/assignableRoles.test.ts` — **Create.** Unit tests for `canAssignRole`/`ASSIGNABLE_ROLES` shape.
- `tests/integration/staffAssignScoping.test.ts` — **Create.** Integration tests for C-1 across `POST` and `PATCH`, including self-role-edit and override-safety.
- `tests/unit/h5RulesHardening.test.ts` — **Create.** Dependency-free regression test: the five rules are closed, and `getFirebaseDb` is gone from `client.ts`.

---

## Task 1: `ASSIGNABLE_ROLES` map + `canAssignRole()` helper

**Files:**
- Modify: `src/lib/auth/permissions.ts` (append after `isBranchLocked`, ~line 417)
- Test: `tests/unit/assignableRoles.test.ts`

**Interfaces:**
- Consumes: `RoleId`, `ROLES` from this same file.
- Produces: `ASSIGNABLE_ROLES: Record<RoleId, RoleId[]>`, `canAssignRole(actorRole: RoleId, targetRole: RoleId): boolean`. Consumed by Tasks 2 and 3.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/assignableRoles.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { ASSIGNABLE_ROLES, canAssignRole, ROLES } from '@/lib/auth/permissions'

describe('ASSIGNABLE_ROLES / canAssignRole (C-1)', () => {
  it('has an entry for every role (Record completeness)', () => {
    for (const role of ROLES) {
      expect(ASSIGNABLE_ROLES[role]).toBeDefined()
      expect(Array.isArray(ASSIGNABLE_ROLES[role])).toBe(true)
    }
  })

  it('never lists super_admin as an assignable target for anyone', () => {
    for (const role of ROLES) {
      expect(ASSIGNABLE_ROLES[role]).not.toContain('super_admin')
    }
  })

  it('super_admin may assign every non-super_admin role', () => {
    for (const role of ROLES) {
      if (role === 'super_admin') continue
      expect(canAssignRole('super_admin', role)).toBe(true)
    }
    expect(canAssignRole('super_admin', 'super_admin')).toBe(false)
  })

  it('blocks the audit escalation paths: hr_admin/admin cannot assign general_manager, doctor, or finance_admin', () => {
    for (const actor of ['hr_admin', 'admin'] as const) {
      expect(canAssignRole(actor, 'general_manager')).toBe(false)
      expect(canAssignRole(actor, 'doctor')).toBe(false)
      expect(canAssignRole(actor, 'finance_admin')).toBe(false)
      expect(canAssignRole(actor, 'admin')).toBe(false)
      expect(canAssignRole(actor, 'hr_admin')).toBe(false)
    }
  })

  it('general_manager cannot assign account-administration or oversight roles', () => {
    for (const target of ['admin', 'hr_admin', 'it_admin', 'general_manager'] as const) {
      expect(canAssignRole('general_manager', target)).toBe(false)
    }
    expect(canAssignRole('general_manager', 'branch_manager')).toBe(true)
    expect(canAssignRole('general_manager', 'doctor')).toBe(true)
  })

  it('operational and specialist roles can assign no one (fail-closed under overrides)', () => {
    for (const actor of ['branch_manager', 'finance_admin', 'it_admin', 'cashier', 'doctor', 'medical_secretary', 'protocol', 'inventory_manager', 'nurse', 'lab_staff'] as const) {
      expect(ASSIGNABLE_ROLES[actor]).toEqual([])
      expect(canAssignRole(actor, 'cashier')).toBe(false)
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/assignableRoles.test.ts`
Expected: FAIL — `ASSIGNABLE_ROLES`/`canAssignRole` are not exported.

- [ ] **Step 3: Write minimal implementation**

Append to `src/lib/auth/permissions.ts` (after `isBranchLocked`, at end of file):

```ts
// --- Phase 43 (C-1): role-assignment authority ---
// Who may ASSIGN which role via POST/PATCH /api/staff. This is a ROLE-IDENTITY
// authority map, NOT a capability check, and is hardcoded the same way the
// super_admin-literal guards are. Per CLAUDE.md's Phase 39 escalation-boundary
// note, the staff routes' role-literal guards must never become capability
// checks — doing so would let a Phase 39 override re-open the escalation this
// closes. Because POST returns the new account's temp password to its creator,
// "assign role R" effectively means "gain R's capabilities," so an assigner
// must never create a role that escalates them past their own ceiling (clinical
// wall, financial authoring, audit/settings, account provisioning) or mint an
// oversight peer/higher. super_admin is blocked separately and unconditionally
// in both routes and never appears as an assignable target here.
// See the plan doc's "Design decision to confirm at go-ahead" table for the
// per-cell rationale behind this membership.
export const ASSIGNABLE_ROLES: Record<RoleId, RoleId[]> = {
  super_admin: ['admin', 'general_manager', 'branch_manager', 'hr_admin', 'finance_admin', 'it_admin', 'cashier', 'doctor', 'medical_secretary', 'protocol', 'inventory_manager', 'nurse', 'lab_staff'],
  general_manager: ['branch_manager', 'finance_admin', 'cashier', 'inventory_manager', 'doctor', 'medical_secretary', 'protocol', 'nurse', 'lab_staff'],
  admin: ['it_admin', 'cashier', 'inventory_manager'],
  hr_admin: ['branch_manager', 'cashier', 'inventory_manager'],
  branch_manager: [],
  finance_admin: [],
  it_admin: [],
  cashier: [],
  doctor: [],
  medical_secretary: [],
  protocol: [],
  inventory_manager: [],
  nurse: [],
  lab_staff: [],
}

export function canAssignRole(actorRole: RoleId, targetRole: RoleId): boolean {
  return ASSIGNABLE_ROLES[actorRole].includes(targetRole)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/assignableRoles.test.ts`
Expected: PASS (all cases).

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: clean. (The `Record<RoleId, RoleId[]>` type forces all 14 keys — a missing role is a compile error, which is the completeness guarantee.)

- [ ] **Step 6: Commit**

```bash
git add src/lib/auth/permissions.ts tests/unit/assignableRoles.test.ts
git commit -m "feat(auth): add ASSIGNABLE_ROLES map + canAssignRole helper (C-1)"
```

---

## Task 2: Enforce `canAssignRole` in `POST /api/staff`

**Files:**
- Modify: `src/app/api/staff/route.ts:37-39` (insert guard immediately after the `ROLES.includes(body.role)` check)
- Test: `tests/integration/staffAssignScoping.test.ts` (create — POST cases)

**Interfaces:**
- Consumes: `canAssignRole` from `@/lib/auth/permissions` (Task 1); `mockNextHeaders`, `withSession` from `../setup/mockSession`; `resetEmulator`, `seedBranch`, `seedStaff` from `../setup/fixtures`.
- Produces: nothing consumed downstream.

- [ ] **Step 1: Write the failing test**

Create `tests/integration/staffAssignScoping.test.ts`:

```ts
import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { POST as postStaff } from '@/app/api/staff/route'
import { resetEmulator, seedBranch, seedStaff } from '../setup/fixtures'

function createRequest(body: unknown) {
  return new Request('http://localhost', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('POST /api/staff — role-assignment authority (C-1)', () => {
  let branchA: string
  let superAdminCookie: string
  let hrAdminCookie: string

  beforeAll(async () => {
    await resetEmulator()
    branchA = (await seedBranch('Assign Scoping Branch A')).id
    superAdminCookie = (await seedStaff({ role: 'super_admin', branchId: branchA, email: 'sa-assign@test.local' })).sessionCookie
    hrAdminCookie = (await seedStaff({ role: 'hr_admin', branchId: branchA, email: 'hr-assign@test.local' })).sessionCookie
  })

  it('hr_admin CANNOT create a general_manager (the C-1 escalation)', async () => {
    const res = await withSession(hrAdminCookie, () =>
      postStaff(createRequest({ role: 'general_manager', name: 'X', email: 'esc-gm@test.local', branchId: branchA }))
    )
    expect(res.status).toBe(403)
  })

  it('hr_admin CANNOT create a doctor or finance_admin', async () => {
    for (const role of ['doctor', 'finance_admin'] as const) {
      const res = await withSession(hrAdminCookie, () =>
        postStaff(createRequest({ role, name: 'X', email: `esc-${role}@test.local`, branchId: branchA }))
      )
      expect(res.status).toBe(403)
    }
  })

  it('hr_admin CAN create an in-authority role (cashier)', async () => {
    const res = await withSession(hrAdminCookie, () =>
      postStaff(createRequest({ role: 'cashier', name: 'Legit Cashier', email: 'ok-cashier@test.local', branchId: branchA }))
    )
    expect(res.status).toBe(201)
  })

  it('super_admin CAN create a general_manager', async () => {
    const res = await withSession(superAdminCookie, () =>
      postStaff(createRequest({ role: 'general_manager', name: 'Legit GM', email: 'ok-gm@test.local', branchId: branchA }))
    )
    expect(res.status).toBe(201)
  })

  it('assigning super_admin is still rejected (unchanged guard, distinct 403)', async () => {
    const res = await withSession(superAdminCookie, () =>
      postStaff(createRequest({ role: 'super_admin', name: 'X', email: 'no-sa@test.local', branchId: branchA }))
    )
    expect(res.status).toBe(403)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npx vitest run tests/integration/staffAssignScoping.test.ts`
Expected: FAIL — the `hr_admin creates general_manager/doctor/finance_admin` cases currently return **201**, not 403 (this is C-1 reproduced).

- [ ] **Step 3: Write minimal implementation**

In `src/app/api/staff/route.ts`, add the import and the guard. Update the import on line 6:

```ts
import { ROLES, isBranchLocked, canAssignRole } from '@/lib/auth/permissions'
```

Insert immediately after the `ROLES.includes(body.role)` check (currently lines 37-39), before the `name` check:

```ts
    if (!ROLES.includes(body.role)) {
      return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
    }
    // C-1: an assigner may only create a role within their authority. Keyed on
    // the actor's role identity (not a capability) so a Phase 39 override can
    // never widen this. super_admin is already rejected above.
    if (!canAssignRole(user.role, body.role)) {
      return NextResponse.json({ error: 'You are not permitted to assign this role' }, { status: 403 })
    }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npx vitest run tests/integration/staffAssignScoping.test.ts`
Expected: PASS (all POST cases).

- [ ] **Step 5: Commit**

```bash
git add src/app/api/staff/route.ts tests/integration/staffAssignScoping.test.ts
git commit -m "fix(auth): enforce role-assignment authority in POST /api/staff (C-1)"
```

---

## Task 3: Enforce `canAssignRole` + self-role-edit block in `PATCH /api/staff/[staffId]`

**Files:**
- Modify: `src/app/api/staff/[staffId]/route.ts:5` (import) and around `:33-45` (insert guards)
- Test: `tests/integration/staffAssignScoping.test.ts` (extend — PATCH cases; add a second `describe` block in the same file)

**Interfaces:**
- Consumes: `canAssignRole` (Task 1), `PATCH as patchStaff` from `@/app/api/staff/[staffId]/route`, same fixtures harness.
- Produces: nothing consumed downstream.

- [ ] **Step 1: Write the failing test**

Append a second `describe` block to `tests/integration/staffAssignScoping.test.ts`. Add `PATCH as patchStaff` to the route import at the top of the file (alongside the existing `POST as postStaff` import — combine into one import line from `@/app/api/staff/route` for POST and a separate import from `@/app/api/staff/[staffId]/route` for PATCH):

```ts
import { PATCH as patchStaff } from '@/app/api/staff/[staffId]/route'
```

```ts
function patchRequest(body: unknown) {
  return new Request('http://localhost', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('PATCH /api/staff/[staffId] — role-assignment authority + self-role-edit (C-1)', () => {
  let branchA: string
  let hrAdminCookie: string
  let hrAdminSelf: { uid: string; sessionCookie: string }

  beforeAll(async () => {
    await resetEmulator()
    branchA = (await seedBranch('Patch Assign Branch A')).id
    const hr = await seedStaff({ role: 'hr_admin', branchId: branchA, email: 'hr-patch@test.local' })
    hrAdminCookie = hr.sessionCookie
    hrAdminSelf = hr
  })

  it('hr_admin CANNOT promote another account to general_manager', async () => {
    const target = await seedStaff({ role: 'cashier', branchId: branchA, email: 'promote-target@test.local' })
    const res = await withSession(hrAdminCookie, () =>
      patchStaff(patchRequest({ role: 'general_manager' }), { params: Promise.resolve({ staffId: target.uid }) })
    )
    expect(res.status).toBe(403)
  })

  it('hr_admin CAN change another account to an in-authority role (branch_manager)', async () => {
    const target = await seedStaff({ role: 'cashier', branchId: branchA, email: 'patch-ok-target@test.local' })
    const res = await withSession(hrAdminCookie, () =>
      patchStaff(patchRequest({ role: 'branch_manager' }), { params: Promise.resolve({ staffId: target.uid }) })
    )
    expect(res.status).toBe(200)
  })

  it('no actor may change their OWN role, even to an otherwise in-authority role', async () => {
    // hr_admin -> branch_manager would pass canAssignRole, but self-edit is blocked.
    const res = await withSession(hrAdminSelf.sessionCookie, () =>
      patchStaff(patchRequest({ role: 'branch_manager' }), { params: Promise.resolve({ staffId: hrAdminSelf.uid }) })
    )
    expect(res.status).toBe(403)
  })

  it('editing a non-role field on your own account still works (self-edit only blocks role changes)', async () => {
    const res = await withSession(hrAdminSelf.sessionCookie, () =>
      patchStaff(patchRequest({ name: 'HR Renamed Self' }), { params: Promise.resolve({ staffId: hrAdminSelf.uid }) })
    )
    expect(res.status).toBe(200)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npx vitest run tests/integration/staffAssignScoping.test.ts`
Expected: FAIL — `hr_admin promotes to general_manager` returns 200 (C-1 in PATCH), and the self-role-edit case returns 200 (no self guard for non-super_admin today).

- [ ] **Step 3: Write minimal implementation**

In `src/app/api/staff/[staffId]/route.ts`, update the import on line 5:

```ts
import { ROLES, isBranchLocked, canAssignRole } from '@/lib/auth/permissions'
```

Insert the two guards in `PATCH`, immediately after the existing `body.role === 'super_admin'` guard (current lines 43-45), so the super_admin-specific messages fire first and the new checks run only for non-super_admin role changes:

```ts
    if (body.role === 'super_admin' && existing.role !== 'super_admin') {
      return NextResponse.json({ error: 'super_admin cannot be assigned through this endpoint' }, { status: 403 })
    }
    // C-1: you may never change your OWN role through this endpoint
    // (self-escalation), regardless of who you are. Non-role self-edits (name,
    // contact, etc.) are unaffected. This is broader than the super_admin-only
    // self guard above and complements it.
    if (user.uid === staffId && 'role' in body && body.role !== undefined) {
      return NextResponse.json({ error: 'You cannot change your own role' }, { status: 403 })
    }
    // C-1: an assigner may only grant a role within their authority. Runs only
    // when the role actually changes — editing other fields of a higher-ranked
    // account stays governed by the existing capability + super_admin guards.
    if ('role' in body && body.role !== undefined && body.role !== existing.role && !canAssignRole(user.role, body.role)) {
      return NextResponse.json({ error: 'You are not permitted to assign this role' }, { status: 403 })
    }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npx vitest run tests/integration/staffAssignScoping.test.ts`
Expected: PASS (all POST and PATCH cases).

- [ ] **Step 5: Run the existing staff-route suite to confirm no regression**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npx vitest run tests/integration/staffRoleEdit.test.ts`
Expected: PASS — the existing super_admin self/actor-guard tests still pass (the new self-role-edit block is consistent with them; the new canAssignRole guard sits after the super_admin guards so those 403s are unchanged).

- [ ] **Step 6: Commit**

```bash
git add src/app/api/staff/[staffId]/route.ts tests/integration/staffAssignScoping.test.ts
git commit -m "fix(auth): enforce role-assignment authority + block self-role-edit in PATCH /api/staff/[staffId] (C-1)"
```

---

## Task 4: Close org-wide client reads + delete dead `getFirebaseDb()` (H-5)

**Files:**
- Modify: `firestore.rules:30,34,38,42,64` (suppliers, products, services, settings, customers)
- Modify: `src/lib/firebase/client.ts:22-24` (delete `getFirebaseDb`)
- Test: `tests/unit/h5RulesHardening.test.ts` (create)

**Interfaces:**
- Consumes: nothing.
- Produces: nothing. `getFirebaseDb` confirmed unused across `src/` (only referenced in old plan docs).

- [ ] **Step 1: Write the failing test**

Create `tests/unit/h5RulesHardening.test.ts`:

```ts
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
  const open = source.indexOf('{', start)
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
    expect(clientSrc).not.toContain("from 'firebase/firestore'")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/h5RulesHardening.test.ts`
Expected: FAIL — the five collections currently read `if request.auth != null`, and `client.ts` still exports `getFirebaseDb` and imports `getFirestore`.

- [ ] **Step 3: Close the five rules**

In `firestore.rules`, change each of these five read lines from `allow read: if request.auth != null;` to `allow read: if false;`, updating the trailing comment to explain the closure. For example, `customers` (currently lines 63-66):

```
    match /customers/{customerId} {
      allow read: if false; // H-5 (Phase 43): closed — customer/patient PII must never be client-readable; all access via Admin SDK /api/customers
      allow write: if false; // all writes go through Admin SDK via /api/customers
    }
```

Apply the identical `allow read: if false;` + updated-comment change to `suppliers` (line 30), `products` (line 34), `services` (line 38), and `settings` (line 42). Use a comment tag `// H-5 (Phase 43): closed` on each so the change is greppable. **Do not touch** the `branches` read rule (line 26) — it is out of the audit's H-5 scope and deliberately left open per its own comment; nor the branch-scoped reads (`staff`/`departments`/`productStock`/`stockMovements`/`sales`), which are a lesser, separately-scoped concern (see the completion-doc note).

- [ ] **Step 4: Delete `getFirebaseDb()` and the now-unused import**

In `src/lib/firebase/client.ts`, delete the `getFirebaseDb` function (lines 22-24) and remove the now-unused `import { getFirestore } from 'firebase/firestore'` on line 3. The file should keep only `getFirebaseApp` and `getFirebaseAuth`.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/unit/h5RulesHardening.test.ts`
Expected: PASS.

- [ ] **Step 6: Typecheck (confirms nothing imported the deleted export)**

Run: `npx tsc --noEmit`
Expected: clean — no source imported `getFirebaseDb` (confirmed by grep during planning).

- [ ] **Step 7: Commit**

```bash
git add firestore.rules src/lib/firebase/client.ts tests/unit/h5RulesHardening.test.ts
git commit -m "fix(rules): close org-wide client reads on customers/products/services/suppliers/settings; delete dead getFirebaseDb (H-5)"
```

---

## Final verification (whole-phase gate)

- [ ] **Typecheck:** `npx tsc --noEmit` → clean.
- [ ] **Lint:** `npx eslint .` → no *new* errors versus the phase-42 baseline (that baseline has known pre-existing debt: the `react-hooks/set-state-in-effect` cluster + a few unused-vars — audit M-7, out of Phase 43 scope). Confirm zero `no-restricted-syntax` violations (the H-1 rule stays green) and that no new files added errors.
- [ ] **Tests:** `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npm test` → all green, count increased by the new suites.
- [ ] **Do NOT gate on `npm run build`** — L-3 (Google-Fonts-at-build-time) fails environmentally; not a Phase 43 defect.

## Live verification (controller + user, post-implementation)

Against real `erp-lfd` data, per the project's standing live-write rule (mint + clean up test accounts). Two explicit negative tests the audit named:
1. **C-1 escalation, closed:** as a real `hr_admin`, `POST /api/staff` with `role: 'general_manager'` → **403** (previously 201 with a temp password). Repeat for `admin`→`doctor`. Then confirm an in-authority create (`hr_admin`→`cashier`) still returns 201. Confirm self-role-edit via `PATCH` on one's own `staffId` → 403.
2. **H-5 client read, closed:** using a real signed-in browser Firebase ID token for a low-privilege role (e.g. `it_admin`/`lab_staff`), attempt a client-side `getFirestore().collection('customers').get()` from the console → **permission denied** (previously returned the full collection). Confirm the app itself is unaffected (all customer data still loads via the Admin-SDK API routes).

Delete every test account/override/doc created, per standing practice.

## Wrap-up deliverables (after verification passes)

1. **Completion report:** `docs/superpowers/plans/2026-08-08-phase-43-preproduction-blockers-completion.md`.
2. **tech-debt.md:** no *new* deferral is expected from C-1/H-5 themselves. If the go-ahead review chooses the stricter GM option (judgment call 1) or otherwise narrows the map, record the accepted residual (e.g. "GM cannot provision clinical staff; must route through super_admin") as a note, not a bug. Also add a one-line note that H-5 leaves the `branches` open-read and the branch-scoped reads in place (dead client paths now that `getFirebaseDb` is gone) as a possible future tightening — explicitly out of Phase 43 scope, per the audit's own H-5 boundary.
3. **CLAUDE.md:** add a Phase 43 prose section (C-1 fix incl. the final agreed `ASSIGNABLE_ROLES` table and the "role-literal, never capability" invariant tie-in to Phase 39; H-5 closure + `getFirebaseDb` deletion). Commit immediately (Process-note discipline).
4. **Tag:** `phase-43-baseline` — only after live verification, and push only on explicit request (tag-on-request-only).

## Self-review (done at plan-writing time)

- **Spec coverage:** C-1 → Tasks 1-3 (map + POST + PATCH + self-edit). H-5 → Task 4 (5 rules + getFirebaseDb + test). Regression tests → Tasks 1-4. All audit-named acceptance points (hr_admin→GM blocked, self-edit blocked, client customer read denied) have tests. ✓
- **Placeholder scan:** no TBD/TODO; all steps carry real code. ✓
- **Type consistency:** `canAssignRole(actorRole, targetRole)` and `ASSIGNABLE_ROLES` names match across Tasks 1-3; `Record<RoleId, RoleId[]>` used consistently. Test harness names (`mockNextHeaders`/`withSession`/`seedStaff`/`seedBranch`/`resetEmulator`) match the existing `staffRoleEdit.test.ts` exactly. ✓
