# Demo Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let `super_admin` mint a real session as any of the app's 13
other roles' existing test accounts (a "View as…" control), so internal
testers can experience the app as each role without real employees'
passwords — the demo-access step of the user-testing-ready program.

**Architecture:** Two new API routes reuse this project's established
custom-token → ID-token → session-cookie exchange pattern (already used by
`/api/auth/login`'s strict path and this project's own live-verification
workflow) to mint a real session for a target account, tracked via a
second httpOnly marker cookie so the original `super_admin` can be
restored with one click. A new Firestore doc maps role → target account
UID. A nav-shell dropdown + persistent banner are the only UI surface.

**Tech Stack:** Next.js App Router route handlers, Firebase Admin SDK
(`firebase-admin/auth`, `firebase-admin/firestore`), Identity Toolkit REST
API, Vitest + Firestore/Auth emulator for integration tests.

**Design doc:** `docs/superpowers/specs/2026-08-13-demo-access-design.md` — read it for full rationale; this plan implements it as-is with no open decisions.

## Global Constraints

- **Authorization is a hardcoded `user.role === 'super_admin'` check, never `hasEffectiveCapability`/a capability.** This must never become reachable via a Phase 39 capability override, matching `canAssignRole`'s precedent (`src/lib/auth/permissions.ts`).
- **Target roles are exactly `ASSIGNABLE_ROLES.super_admin`** (the existing 13-entry map from Phase 43) — reuse it directly, do not define a parallel list. `targetRole: 'super_admin'` and any unrecognized string are rejected with 400.
- **Do not modify `/api/auth/session` or `/api/auth/login`** — this phase adds two new routes only. `/api/auth/session`'s `STRICT_AUDIT_ROLES` rejection is specific to that route and must not be reused for the new routes (it would wrongly block demo-viewing as `admin`/`general_manager`).
- **No rate-limiting** on the new routes — gated behind an already-authenticated `super_admin` session, not a guessable surface.
- **No direct role-to-role switching** without returning to `super_admin` first (exit, then start again) — v1 scope.
- **Reuses existing test accounts** (`test.doctor@`, `downtown.manager@`, etc., per `.claude/skills/verify`) — no new accounts provisioned.
- **This is a permanent feature**, not environment-flagged or meant to be removed later.

---

## Task 1: `config/demoAccounts` — Firestore rule, rules test, setup script

**Files:**
- Modify: `firestore.rules`
- Modify: `tests/unit/h5RulesHardening.test.ts`
- Create: `scripts/setup-demo-accounts.js`

**Interfaces:**
- Produces: a Firestore doc at `config/demoAccounts` with one field per
  non-`super_admin` `RoleId`, value = that role's test account UID. Admin
  SDK read/write only. Task 2 reads this doc by role-name field lookup.

- [ ] **Step 1: Write the failing rules test**

Add a new `describe` block to the existing
`tests/unit/h5RulesHardening.test.ts` (it already has the `matchBlock`
helper and this exact `if false`-checking pattern for `saleIdempotency` —
follow that block's shape):

```ts
describe('demo-access: config collection (target account map) is fully closed', () => {
  it('config read AND write are both closed (Admin SDK only)', () => {
    const block = matchBlock(rules, 'config')
    expect(block).toMatch(/allow read,\s*write:\s*if false/)
    expect(block).not.toMatch(/allow read[^;]*if request\.auth/)
    expect(block).not.toMatch(/allow write[^;]*if request\.auth/)
  })
})
```

- [ ] **Step 2: Run the test, confirm it fails**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npm test` (this project's `test` script always boots all three emulators via `firebase emulators:exec` regardless of which files need them — there's no lighter single-file invocation established in this codebase, so use the same full command every other task uses).
Expected: the new `demo-access: config collection...` test in `tests/unit/h5RulesHardening.test.ts`'s output shows FAIL — `matchBlock` throws `no match block for config` (the rule doesn't exist yet). Everything else in the suite stays green.

- [ ] **Step 3: Add the Firestore rule**

In `firestore.rules`, add a new block immediately after the
`saleIdempotency` block (around line 123, before `roleCapabilityOverrides`):

```
    match /config/{docId} {
      allow read, write: if false; // Admin SDK only — demo-view target-account map (config/demoAccounts), see docs/superpowers/specs/2026-08-13-demo-access-design.md
    }
```

- [ ] **Step 4: Run the test again, confirm it passes**

Run the same command as Step 2. Expected: the new test now shows PASS,
full suite green.

- [ ] **Step 5: Write the setup script**

Create `scripts/setup-demo-accounts.js`, matching
`scripts/demo/seed-batch1.js`'s exact `.env.local`-loading + Admin SDK init
boilerplate (copy its first 16 lines verbatim), then:

```js
// Populates config/demoAccounts with { [role]: uid } for every
// non-super_admin role, by querying the real `staff` collection for one
// account per role — run once against real erp-lfd after this phase
// ships. Does NOT run automatically as part of any test; it's ops
// tooling, same category as scripts/demo/seed-batch1.js.
const NON_SUPER_ADMIN_ROLES = [
  'admin', 'general_manager', 'branch_manager', 'hr_admin', 'finance_admin',
  'it_admin', 'cashier', 'inventory_manager', 'doctor', 'medical_secretary',
  'nurse', 'lab_staff', 'protocol',
]

async function main() {
  const map = {}
  const missing = []
  for (const role of NON_SUPER_ADMIN_ROLES) {
    const snap = await db.collection('staff').where('role', '==', role).limit(1).get()
    if (snap.empty) {
      missing.push(role)
      continue
    }
    map[role] = snap.docs[0].id
  }
  await db.collection('config').doc('demoAccounts').set(map)
  console.log(`Wrote config/demoAccounts with ${Object.keys(map).length}/${NON_SUPER_ADMIN_ROLES.length} roles.`)
  if (missing.length) {
    console.warn(`No staff account found for: ${missing.join(', ')} — these roles will 500 from /api/auth/demo-view until an account exists and this script is re-run.`)
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1) })
```

- [ ] **Step 6: Do NOT run the script yet**

This script targets real production `erp-lfd` — it is not part of this
task's automated verification and must not be run against production
during implementation. Running it is a post-merge operational step (same
as `scripts/demo/seed-batch1.js`'s own usage note).

- [ ] **Step 7: Commit**

```bash
git add firestore.rules tests/unit/h5RulesHardening.test.ts scripts/setup-demo-accounts.js
git commit -m "feat(demo-access): config/demoAccounts Firestore doc, rules, setup script"
```

---

## Task 2: Demo-view start + exit API routes

**Files:**
- Create: `src/lib/auth/demoView.ts`
- Modify: `src/lib/auth/session.ts`
- Modify: `src/lib/types/audit.ts`
- Create: `src/app/api/auth/demo-view/route.ts`
- Create: `src/app/api/auth/demo-view/exit/route.ts`
- Test: `tests/integration/demoView.test.ts`

**Interfaces:**
- Consumes: `getSessionUser()`, `SessionUser` (`@/lib/auth/server-guard`);
  `ASSIGNABLE_ROLES`, `RoleId` (`@/lib/auth/permissions`);
  `sessionCookieOptions()`, `SESSION_MAX_AGE_SECONDS`, `isSecureEnvironment()`
  (`@/lib/auth/session`); `writeAuditLog()` (`@/lib/audit/log`);
  `getAdminAuth()`, `getAdminFirestore()` (`@/lib/firebase/admin`);
  `config/demoAccounts` doc (Task 1).
- Produces: `mintSessionCookieForUid(uid: string): Promise<string>`
  (`@/lib/auth/demoView`) — Task 3 does not need this directly, but any
  future route minting a session for a known UID should reuse it rather
  than re-deriving the exchange. `DEMO_ACTOR_COOKIE_NAME: string`,
  `demoActorCookieOptions(): CookieOptions` (`@/lib/auth/session`) —
  consumed by Task 3's layout read and by this task's own exit route.
  `AuditAction` gains `'demo_view_start' | 'demo_view_end'`.

- [ ] **Step 1: Write the failing integration test**

Create `tests/integration/demoView.test.ts`:

```ts
import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { POST as postDemoViewStart } from '@/app/api/auth/demo-view/route'
import { POST as postDemoViewExit } from '@/app/api/auth/demo-view/exit/route'
import { getAdminFirestore, getAdminAuth } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff } from '../setup/fixtures'
import { SESSION_COOKIE_NAME, DEMO_ACTOR_COOKIE_NAME } from '@/lib/auth/session'

function jsonRequest(body: unknown): Request {
  return new Request('http://localhost', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function emptyRequest(): Request {
  return new Request('http://localhost', { method: 'POST' })
}

// There can be two Set-Cookie headers on one response (session cookie +
// demoActorUid marker) — res.headers.get('set-cookie') only returns one,
// so this reads the full multi-value list, with a fallback split for a
// runtime whose fetch Headers lacks getSetCookie().
function getSetCookieValue(res: Response, name: string): string | undefined {
  const raw: string[] = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ?? '').split(/,(?=\s*\w+=)/)
  for (const c of raw) {
    if (c.trim().startsWith(`${name}=`)) return c.trim().split(';')[0].split('=')[1]
  }
  return undefined
}

function hasMaxAgeZero(res: Response, name: string): boolean {
  const raw: string[] = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ?? '').split(/,(?=\s*\w+=)/)
  return raw.some((c) => c.trim().startsWith(`${name}=`) && /max-age=0/i.test(c))
}

describe('POST /api/auth/demo-view (start) and /api/auth/demo-view/exit', () => {
  let branchA: string
  let superAdminCookie: string
  let superAdminUid: string
  let cashierUid: string
  let hrAdminCookie: string

  beforeAll(async () => {
    await resetEmulator()
    const b = await seedBranch('Demo View Test Branch')
    branchA = b.id

    const sa = await seedStaff({ role: 'super_admin', branchId: branchA, email: 'sa-demoview@test.local' })
    superAdminCookie = sa.sessionCookie
    superAdminUid = sa.uid

    const cashier = await seedStaff({ role: 'cashier', branchId: branchA, email: 'cashier-demoview@test.local' })
    cashierUid = cashier.uid

    hrAdminCookie = (await seedStaff({ role: 'hr_admin', branchId: branchA, email: 'hr-demoview@test.local' })).sessionCookie

    await getAdminFirestore().collection('config').doc('demoAccounts').set({ cashier: cashierUid })
  })

  it('rejects a non-super_admin actor with 403', async () => {
    const res = await withSession(hrAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'cashier' })))
    expect(res.status).toBe(403)
  })

  it('rejects targetRole: super_admin with 400', async () => {
    const res = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'super_admin' })))
    expect(res.status).toBe(400)
  })

  it('rejects an unrecognized role string with 400', async () => {
    const res = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'not_a_role' })))
    expect(res.status).toBe(400)
  })

  it('returns 500 with a specific error when the target role has no configured account', async () => {
    const res = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'doctor' })))
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toMatch(/not configured/i)
  })

  it('super_admin starting a demo view as cashier: session cookie carries cashier claims, marker cookie is the real actor, audit entry written', async () => {
    const res = await withSession(superAdminCookie, () => postDemoViewStart(jsonRequest({ targetRole: 'cashier' })))
    expect(res.status).toBe(200)

    const sessionCookieValue = getSetCookieValue(res, SESSION_COOKIE_NAME)
    expect(sessionCookieValue).toBeTruthy()
    const decoded = await getAdminAuth().verifySessionCookie(sessionCookieValue!, true)
    expect(decoded.role).toBe('cashier')
    expect(decoded.uid).toBe(cashierUid)

    expect(getSetCookieValue(res, DEMO_ACTOR_COOKIE_NAME)).toBe(superAdminUid)

    const auditSnap = await getAdminFirestore().collection('auditLogs')
      .where('action', '==', 'demo_view_start').where('actorUid', '==', superAdminUid).get()
    expect(auditSnap.empty).toBe(false)
    const entry = auditSnap.docs[0].data()
    expect(entry.targetUid).toBe(cashierUid)
    expect(entry.details.targetRole).toBe('cashier')
  })

  it('exit with no demoActorUid cookie returns 400', async () => {
    const res = await postDemoViewExit(emptyRequest())
    expect(res.status).toBe(400)
  })

  it('exit restores the real super_admin session, clears the marker cookie, writes a demo_view_end audit entry', async () => {
    // The shared cookies() mock (tests/setup/mockSession.ts) exposes one
    // active cookie value regardless of the name the route asks for — the
    // exit route only ever reads DEMO_ACTOR_COOKIE_NAME, so passing the
    // real super_admin's raw uid as the "active cookie" value here
    // correctly simulates the marker cookie without touching the shared
    // mock helper.
    const res = await withSession(superAdminUid, () => postDemoViewExit(emptyRequest()))
    expect(res.status).toBe(200)

    const sessionCookieValue = getSetCookieValue(res, SESSION_COOKIE_NAME)
    const decoded = await getAdminAuth().verifySessionCookie(sessionCookieValue!, true)
    expect(decoded.uid).toBe(superAdminUid)
    expect(decoded.role).toBe('super_admin')

    expect(hasMaxAgeZero(res, DEMO_ACTOR_COOKIE_NAME)).toBe(true)

    const auditSnap = await getAdminFirestore().collection('auditLogs')
      .where('action', '==', 'demo_view_end').where('actorUid', '==', superAdminUid).get()
    expect(auditSnap.empty).toBe(false)
  })

  it('exit refuses to restore access if the account is no longer super_admin, and still clears the marker cookie', async () => {
    const demoted = await seedStaff({ role: 'branch_manager', branchId: branchA, email: 'demoted-demoview@test.local' })
    const res = await withSession(demoted.uid, () => postDemoViewExit(emptyRequest()))
    expect(res.status).toBe(403)
    expect(hasMaxAgeZero(res, DEMO_ACTOR_COOKIE_NAME)).toBe(true)
  })
})
```

- [ ] **Step 2: Run the test, confirm it fails**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npm test`
Expected: FAIL — the imported route modules and `DEMO_ACTOR_COOKIE_NAME`/`SESSION_COOKIE_NAME` export don't exist yet (`SESSION_COOKIE_NAME` currently isn't exported from `session.ts` either — see Step 3).

- [ ] **Step 3: Extend `src/lib/types/audit.ts`**

Add to the `AuditAction` union (after the existing `'role_capability_override_change'` line):

```ts
  | 'demo_view_start' | 'demo_view_end'
```

- [ ] **Step 4: Extend `src/lib/auth/session.ts`**

Append to the existing file (it currently exports `SESSION_COOKIE_NAME`,
`SESSION_MAX_AGE_SECONDS`, `isSecureEnvironment`, `sessionCookieOptions`):

```ts
export const DEMO_ACTOR_COOKIE_NAME = '__demo_actor'

export function demoActorCookieOptions() {
  return {
    name: DEMO_ACTOR_COOKIE_NAME,
    httpOnly: true,
    secure: isSecureEnvironment(),
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  }
}
```

- [ ] **Step 5: Create `src/lib/auth/demoView.ts`**

```ts
import { getAdminAuth } from '@/lib/firebase/admin'
import { SESSION_MAX_AGE_SECONDS } from '@/lib/auth/session'

// Mints a real Firebase session cookie for `uid` via the same
// custom-token -> ID-token exchange this project's engineering
// live-verification workflow already uses (.claude/skills/verify) and
// /api/auth/login's strict path already uses for password sign-in.
// Shared by both /api/auth/demo-view (start) and
// /api/auth/demo-view/exit — both need to mint a session for a specific,
// already-known UID, never a password.
export async function mintSessionCookieForUid(uid: string): Promise<string> {
  const auth = getAdminAuth()
  const customToken = await auth.createCustomToken(uid)

  // Environment-aware, unlike /api/auth/login's hardcoded real URL — this
  // is what makes this route's own behavior testable against the
  // emulator (see tests/setup/fixtures.ts's mintSessionCookie, which
  // established this exact conditional for test fixtures already).
  const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY
  const url = emulatorHost
    ? `http://${emulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-key`
    : `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: customToken, returnSecureToken: true }),
  })
  if (!res.ok) {
    throw new Error(`demo-view: failed to exchange custom token (${res.status})`)
  }
  const { idToken } = await res.json()
  return auth.createSessionCookie(idToken, { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 })
}
```

- [ ] **Step 6: Create `src/app/api/auth/demo-view/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth/server-guard'
import { ASSIGNABLE_ROLES, type RoleId } from '@/lib/auth/permissions'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { sessionCookieOptions, demoActorCookieOptions } from '@/lib/auth/session'
import { mintSessionCookieForUid } from '@/lib/auth/demoView'
import { writeAuditLog } from '@/lib/audit/log'

// The 13 non-super_admin roles super_admin can demo-view as — reuses
// ASSIGNABLE_ROLES.super_admin (Phase 43's role-assignment map) rather
// than redefining a parallel list, since it already is exactly that set.
const DEMO_TARGET_ROLES: RoleId[] = ASSIGNABLE_ROLES.super_admin

export async function POST(request: Request) {
  // Hardcoded identity check, not hasEffectiveCapability — must never
  // become reachable via a Phase 39 capability override. See
  // docs/superpowers/specs/2026-08-13-demo-access-design.md.
  const user = await getSessionUser()
  if (!user || user.role !== 'super_admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const targetRole = body.targetRole as RoleId | undefined
  if (!targetRole || !DEMO_TARGET_ROLES.includes(targetRole)) {
    return NextResponse.json({ error: 'targetRole must be one of the 13 non-super_admin roles' }, { status: 400 })
  }

  const configDoc = await getAdminFirestore().collection('config').doc('demoAccounts').get()
  const targetUid = configDoc.data()?.[targetRole] as string | undefined
  if (!targetUid) {
    return NextResponse.json({ error: `Demo account not configured for role '${targetRole}'` }, { status: 500 })
  }

  const sessionCookie = await mintSessionCookieForUid(targetUid)

  const response = NextResponse.json({ ok: true })
  response.cookies.set(sessionCookieOptions().name, sessionCookie, sessionCookieOptions())
  response.cookies.set(demoActorCookieOptions().name, user.uid, demoActorCookieOptions())

  await writeAuditLog({
    action: 'demo_view_start',
    actorUid: user.uid,
    actorEmail: user.email,
    targetUid,
    branchId: user.branchId,
    details: { targetRole },
  })

  return response
}
```

- [ ] **Step 7: Create `src/app/api/auth/demo-view/exit/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getAdminAuth } from '@/lib/firebase/admin'
import { sessionCookieOptions, demoActorCookieOptions } from '@/lib/auth/session'
import { mintSessionCookieForUid } from '@/lib/auth/demoView'
import { writeAuditLog } from '@/lib/audit/log'

export async function POST() {
  const cookieStore = await cookies()
  const demoActorUid = cookieStore.get(demoActorCookieOptions().name)?.value
  if (!demoActorUid) {
    return NextResponse.json({ error: 'Not currently in a demo view' }, { status: 400 })
  }

  const clearedActorCookie = { ...demoActorCookieOptions(), maxAge: 0 }

  // Re-check LIVE claims, never trust the cookie alone — the account may
  // have been demoted or deleted since demo view started.
  let userRecord
  try {
    userRecord = await getAdminAuth().getUser(demoActorUid)
  } catch {
    const response = NextResponse.json({ error: 'Original account no longer exists' }, { status: 403 })
    response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)
    return response
  }

  if (userRecord.customClaims?.role !== 'super_admin') {
    const response = NextResponse.json({ error: 'Original account is no longer super_admin' }, { status: 403 })
    response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)
    return response
  }

  const sessionCookie = await mintSessionCookieForUid(demoActorUid)

  const response = NextResponse.json({ ok: true })
  response.cookies.set(sessionCookieOptions().name, sessionCookie, sessionCookieOptions())
  response.cookies.set(clearedActorCookie.name, '', clearedActorCookie)

  await writeAuditLog({
    action: 'demo_view_end',
    actorUid: demoActorUid,
    actorEmail: userRecord.email ?? null,
    branchId: (userRecord.customClaims?.branchId as string) ?? null,
    details: null,
  })

  return response
}
```

- [ ] **Step 8: Run the test, confirm it passes**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npm test`
Expected: PASS — all `demoView.test.ts` cases green, full suite otherwise unchanged.

- [ ] **Step 9: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 10: Commit**

```bash
git add src/lib/auth/demoView.ts src/lib/auth/session.ts src/lib/types/audit.ts src/app/api/auth/demo-view tests/integration/demoView.test.ts
git commit -m "feat(demo-access): demo-view start/exit routes — super_admin session-mint impersonation"
```

---

## Task 3: UI — nav dropdown + persistent banner

**Files:**
- Create: `src/components/layout/DemoViewControls.tsx`
- Modify: `src/components/layout/NavShell.tsx`
- Modify: `src/app/(dashboard)/layout.tsx`

**Interfaces:**
- Consumes: `ASSIGNABLE_ROLES`, `RoleId` (`@/lib/auth/permissions`);
  `Button`, `Alert` (`@/components/ui/`); `POST /api/auth/demo-view` and
  `POST /api/auth/demo-view/exit` (Task 2); `demoActorCookieOptions()`
  (`@/lib/auth/session`, Task 2).
- Produces: `DemoViewDropdown` (no props), `DemoViewBanner({ role: RoleId })`
  — both exported from `@/components/layout/DemoViewControls`, consumed
  only by `NavShell.tsx`.

This task has no automated test — this project has no component-rendering
test framework (confirmed precedent: Phase 24's completion notes,
`docs/tech-debt.md`). Verification is `tsc`/`eslint` clean plus a manual
click-through, matching every other UI-only task in this project's
history.

- [ ] **Step 1: Create `src/components/layout/DemoViewControls.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'
import Alert from '@/components/ui/Alert'
import { ASSIGNABLE_ROLES, type RoleId } from '@/lib/auth/permissions'

const DEMO_TARGET_ROLES: RoleId[] = ASSIGNABLE_ROLES.super_admin

// Display-only — same humanizeRole every other role-displaying component
// in this codebase defines locally (NavShell.tsx, StaffForm.tsx,
// StaffTable.tsx, RoleReassignmentTable.tsx, ConversationList.tsx,
// ThreadView.tsx). Never used for any access decision.
function humanizeRole(role: string): string {
  return role
    .split('_')
    .map((word) => (word === 'hr' || word === 'it' ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ')
}

export function DemoViewDropdown() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function startDemoView(targetRole: string) {
    if (!targetRole) return
    setLoading(true)
    setError(null)
    const res = await fetch('/api/auth/demo-view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetRole }),
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? 'Failed to start demo view')
      setLoading(false)
      return
    }
    router.push('/dashboard')
    router.refresh()
  }

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="View as role"
        disabled={loading}
        defaultValue=""
        onChange={(e) => startDemoView(e.target.value)}
        className="min-h-11 rounded-[var(--radius-control)] border border-mist bg-surface px-2 text-sm text-ink"
      >
        <option value="" disabled>
          View as…
        </option>
        {DEMO_TARGET_ROLES.map((role) => (
          <option key={role} value={role}>
            {humanizeRole(role)}
          </option>
        ))}
      </select>
      {error && (
        <Alert tone="error" inline size="xs">
          {error}
        </Alert>
      )}
    </div>
  )
}

export function DemoViewBanner({ role }: { role: RoleId }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function exitDemoView() {
    setLoading(true)
    setError(null)
    const res = await fetch('/api/auth/demo-view/exit', { method: 'POST' })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? 'Failed to exit demo view')
      setLoading(false)
      return
    }
    router.push('/dashboard')
    router.refresh()
  }

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 border-b border-warning bg-warning/10 px-4 md:px-6 py-2 text-sm text-warning print:hidden"
    >
      <span className="font-medium">Viewing as {humanizeRole(role)} — demo view</span>
      <div className="flex items-center gap-3">
        {error && (
          <Alert tone="error" inline size="xs">
            {error}
          </Alert>
        )}
        <Button variant="secondary" loading={loading} onClick={exitDemoView}>
          Exit demo view
        </Button>
      </div>
    </div>
  )
}
```

Note: `Button` is used at its default size deliberately — do not pass a
`className` trying to shrink it (`Alert.tsx`'s own comment documents why a
caller's `className` can't reliably win against Tailwind's generated
stylesheet ordering; this codebase has zero instances of fighting that,
and this task shouldn't be the first).

- [ ] **Step 2: Modify `src/components/layout/NavShell.tsx`**

Add the import (with the other component imports, around line 8):

```ts
import { DemoViewDropdown, DemoViewBanner } from './DemoViewControls'
```

Change the component signature (line 35) to accept the new prop:

```ts
export default function NavShell({ user, isDemoView, children }: { user: SessionUser; isDemoView: boolean; children: React.ReactNode }) {
```

Insert the banner immediately inside the right-hand column div, before the
existing `<header>` (currently line 70):

```tsx
      <div className="flex flex-1 flex-col min-w-0">
        {isDemoView && <DemoViewBanner role={user.role} />}
        <header className="flex items-center justify-between gap-2 border-b border-mist bg-surface px-4 md:px-6 py-3.5 sticky top-0 z-30 print:hidden">
```

Add the dropdown into the header's right-hand control cluster, right
before the existing `NotificationBell` line (currently line 85):

```tsx
          {!isDemoView && user.role === 'super_admin' && <DemoViewDropdown />}
          <NotificationBell />
```

- [ ] **Step 3: Modify `src/app/(dashboard)/layout.tsx`**

```tsx
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { getSessionUser } from '@/lib/auth/server-guard'
import { demoActorCookieOptions } from '@/lib/auth/session'
import NavShell from '@/components/layout/NavShell'
import ToastProvider from '@/components/ui/ToastProvider'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Middleware (Task 5) only checked cookie presence. This is the actual
  // data-bearing check — verifies the session cookie and resolves the user.
  const user = await getSessionUser()
  if (!user) redirect('/login')

  const cookieStore = await cookies()
  const isDemoView = Boolean(cookieStore.get(demoActorCookieOptions().name)?.value)

  return (
    <ToastProvider>
      <NavShell user={user} isDemoView={isDemoView}>{children}</NavShell>
    </ToastProvider>
  )
}
```

- [ ] **Step 4: Type-check and lint**

Run: `npx tsc --noEmit`
Expected: clean.

Run: `npx eslint .`
Expected: 39 problems (34 errors, 5 warnings) — the current baseline as of
Phase 44.1's completion (38 problems, plus one parked pre-existing Minor:
an unused `MAX_STRING` import in `src/app/api/settings/route.ts`, tracked
but not fixed). Zero new problems beyond that count.

- [ ] **Step 5: Run the full test suite**

Run: `export PATH="/c/Program Files/Eclipse Adoptium/jdk-21.0.11.10-hotspot/bin:$PATH" && npm test`
Expected: all green, unchanged from Task 2's count (this task adds no new
tests).

- [ ] **Step 6: Commit**

```bash
git add src/components/layout/DemoViewControls.tsx src/components/layout/NavShell.tsx "src/app/(dashboard)/layout.tsx"
git commit -m "feat(demo-access): nav dropdown + persistent banner for viewing as another role"
```

---

## Self-Review (author)

- **Spec coverage:** Authorization (hardcoded check) → Task 2 Step 6.
  Data model (`config/demoAccounts`, rules, setup script) → Task 1.
  Start/exit routes, both audit actions → Task 2. UI (dropdown + banner,
  placement, hidden-while-active) → Task 3. Exit's live-claims re-check →
  Task 2 Step 7. All spec sections covered.
- **Placeholder scan:** every step has literal, complete code; no "TBD" or
  "add appropriate handling."
- **Type consistency:** `mintSessionCookieForUid(uid: string): Promise<string>`
  used identically in both routes. `DEMO_ACTOR_COOKIE_NAME`/
  `demoActorCookieOptions()` defined once in Task 2 Step 4, consumed
  identically in both routes and in Task 3's layout. `RoleId`/
  `ASSIGNABLE_ROLES.super_admin` used identically as the target-role list
  in both the start route and the dropdown component — no drift between
  server-side validation and what the UI offers.
