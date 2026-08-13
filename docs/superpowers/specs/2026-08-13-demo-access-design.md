# Demo Access — Design

**Date:** 2026-08-13
**Status:** Approved (brainstorming session), ready for planning
**Program context:** third step of the "user-testing-ready" initiative (demo-data
seeding and full responsiveness rollout are already shipped and deployed —
see `CLAUDE.md`'s "NEW INITIATIVE" note and Phase 44.1's completion). This
phase gives internal testers (you and your team — external exposure is
explicitly out of scope) a way to experience the app as any of this
project's 14 roles without distributing real employee passwords.

## Problem

The demo dataset seeded into real `erp-lfd` (Phase "demo-data", `b138912`)
is attributed to this project's existing per-role test accounts
(`test.doctor@`, `downtown.manager@`, etc. — one real account per role,
documented in `.claude/skills/verify`). Reviewing the app as, say, a
`doctor` or `cashier` today means manually minting a custom token via a
one-off script and driving a raw `fetch()` through dev tools — the exact
workflow `.claude/skills/verify` documents for engineering verification,
not something a tester should have to do. This phase turns that workflow
into a real, audited, in-app feature.

## Chosen approach: true impersonation via session-cookie exchange

`super_admin` mints a real Firebase session cookie for a target role's
existing test account, reusing this project's own established
custom-token-exchange pattern (already used for engineering live
verification since Phase 8, and functionally identical to how
`/api/auth/login`'s strict path already calls the Identity Toolkit REST
API server-side). Every server-side capability check, branch-scoping rule,
and Server-Component render then behaves exactly as it would for a real
user of that role — no parallel "demo mode" logic exists anywhere else in
the app.

**Two alternatives considered and rejected:**
- **Client-side preview toggle** (fake the UI shell for a role without
  changing the real session) — rejected. This app's actual enforcement is
  server-computed (RSC + capability checks), so a preview toggle would show
  a plausible-looking UI that lies about what that role can really see or
  do — the opposite of useful for UI/UX testing.
- **Distribute per-role passwords directly** — rejected per explicit
  preference for a role-switcher over managing/distributing 14 more
  credentials.

## Authorization: hardcoded, not a capability check

Gated to `user.role === 'super_admin'` as a literal identity check — never
`hasCapability`/`hasEffectiveCapability`. This matches the established
precedent in this codebase for the small set of checks that must never be
reachable through a Phase 39 capability override: `canAssignRole`
(`src/lib/auth/permissions.ts`, Phase 43) and the `STRICT_AUDIT_ROLES`
login-path checks. This feature is arguably the single most powerful
action in the app — a full session as any other account — so it gets the
same treatment. **A future capability-based refactor of this check would
reopen exactly the escalation class Phase 39's own design memo warns
against; don't do it.**

## Data model

**New Firestore doc: `config/demoAccounts`** — one field per non-`super_admin`
role, value = that role's existing test account UID:

```
{
  admin: "uid...",
  general_manager: "uid...",
  branch_manager: "uid...",
  hr_admin: "uid...",
  finance_admin: "uid...",
  it_admin: "uid...",
  cashier: "uid...",
  inventory_manager: "uid...",
  doctor: "uid...",
  medical_secretary: "uid...",
  nurse: "uid...",
  lab_staff: "uid...",
  protocol: "uid...",
}
```

Admin-SDK read/write only — Firestore rules add `if false` for this doc,
matching every other admin-managed collection in this app (`settings`,
`customers`, etc. per Phase 43's H-5). Populated once by a small setup
script (same shape as `scripts/demo/seed-batch1.js`): query `staff` for
one account per role, write the map. Reasoning for a Firestore doc over a
hardcoded map in source: these are environment-specific real account UIDs
tied to `erp-lfd` specifically, not business logic — hardcoding them would
mean a redeploy every time a test account changes, the same reasoning that
already keeps Firebase config out of source as env vars.

**Two new audit actions**, following the existing `login`/`login_failed`
naming convention: `demo_view_start` (`actorUid` = the real `super_admin`,
`targetUid` = the demo account, `details: { targetRole }`) and
`demo_view_end` (`actorUid` = the restored real `super_admin`).

## Routes

**`POST /api/auth/demo-view`** — start viewing as a role.

1. Resolve the caller's session the normal way; if `role !== 'super_admin'`,
   403 (hardcoded check, see above — no capability path).
2. Validate `targetRole` is one of the 13 non-`super_admin` `RoleId`
   values; reject `'super_admin'` itself and any unrecognized string with
   400.
3. Read `config/demoAccounts`, look up the target UID for `targetRole`. If
   the doc doesn't exist yet or has no field for that role, return 500 with
   a specific "demo account not configured for this role" error — not a
   generic failure — since this is a real, actionable setup gap (the setup
   script hasn't run yet, or a role was added since), not a caller error.
4. `getAdminAuth().createCustomToken(targetUid)`, exchange it via
   `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=<NEXT_PUBLIC_FIREBASE_API_KEY>`
   (same env var and call shape `/api/auth/login` already uses for
   `signInWithPassword` — a sibling REST method on the same API, not a new
   integration).
5. `getAdminAuth().createSessionCookie(idToken, { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 })`,
   set it via `sessionCookieOptions()` (`src/lib/auth/session.ts`) —
   **this route must NOT reuse `/api/auth/session`'s handler as-is**: that
   route's H-1 fix (Phase 42) rejects any `STRICT_AUDIT_ROLES` token with a
   403 + `login_failed` audit entry, which would wrongly block demo-viewing
   as `admin`/`general_manager`. This route implements its own minimal
   cookie-setting logic, sharing only `sessionCookieOptions`/
   `SESSION_MAX_AGE_SECONDS` from `src/lib/auth/session`, not the route
   handler itself.
6. Set a second httpOnly cookie, `demoActorUid` = the real `super_admin`'s
   UID, same `maxAge`/`secure`/`sameSite` as the session cookie.
7. Write the `demo_view_start` audit entry.
8. Return 200; the client reloads to `/dashboard`.

**`POST /api/auth/demo-view/exit`** — return to the real account.

1. Read the `demoActorUid` cookie; 400 if absent (not currently demo-viewing).
2. Re-verify that UID's *current* custom claims still say `super_admin` —
   defends against restoring elevated access off a stale marker if that
   account was demoted mid-session (the same defensive-re-check spirit as
   this app's other privilege-adjacent guards). **If the check fails
   (account no longer `super_admin`, or no longer exists): do not mint any
   session. Clear the `demoActorUid` cookie regardless (it's now
   meaningless either way), return 403, and let the client redirect to
   `/login` — the person must re-authenticate through the real login flow
   rather than being silently handed back a stale privilege level.**
3. Same mint → exchange → `createSessionCookie` → set-cookie sequence as
   step 4-5 above, targeting the real `super_admin`'s UID.
4. Clear the `demoActorUid` cookie.
5. Write the `demo_view_end` audit entry.
6. Return 200; the client reloads to `/dashboard`.

## UI

**Nav-shell dropdown** (`NavShell.tsx`, alongside the existing
offline-queue indicator) — visible only when the real session role is
`super_admin`: a "View as…" control listing the 13 non-`super_admin`
roles. Selecting one `POST`s to `/api/auth/demo-view`, then reloads.

**Persistent banner** — while the `demoActorUid` cookie is present,
`NavShell.tsx` renders an unmissable, distinctly-styled bar above the
normal nav ("Viewing as {role} — demo view" + an "Exit demo view" button
that `POST`s to `/api/auth/demo-view/exit`). The "View as…" dropdown is
hidden while this banner is showing — starting a new demo view always
requires returning to the real `super_admin` session first via Exit, which
keeps the start-route's authorization check simple (it only ever needs to
check the real session's role, never a demo-view-inherited one).

## Explicit scope decisions

- **Targets include `admin` and `general_manager`** (the two other
  `STRICT_AUDIT_ROLES`). The strict-login path protects *password-based*
  login specifically; this feature never touches password verification —
  it's an already-audited `super_admin` privilege, the same trust category
  Phase 39's capability-override system already extends to `super_admin`.
- **No additional rate-limiting** beyond normal session auth — this isn't a
  guessable/brute-forceable surface, it's gated behind an already-fully-
  authenticated `super_admin` session.
- **No direct role-to-role switching** without returning to `super_admin`
  first — v1 simplicity, deferred as a possible future enhancement.
- **This is a permanent feature**, not gated behind an environment flag or
  meant to be removed after the testing program ends — same trust model as
  this app's other "super_admin can do extraordinary things, fully
  audited" precedents (Phase 39 overrides, the demote-then-delete property
  accepted in Phase 38.6).

## Testing

Integration tests (emulator-backed, matching this project's convention):
- Non-`super_admin` actor gets 403 from `demo-view` start.
- `super_admin` can start a demo view targeting each of the 13 roles; the
  resulting session cookie's decoded claims match that role's real
  `staff` doc.
- `targetRole: 'super_admin'` and an unrecognized role string both 400.
- `exit` correctly restores the original actor's session and clears the
  marker cookie.
- `exit` with no `demoActorUid` cookie present → 400.
- Both `demo_view_start` and `demo_view_end` audit entries are written
  with the correct `actorUid`/`targetUid`/`details`.
- Defensive re-check: if the `demoActorUid` account's role has changed
  away from `super_admin` between start and exit, `exit` returns 403,
  mints no session, and still clears the marker cookie.

Live verification: exercise the real nav dropdown and banner against real
`erp-lfd` data for a representative sample of roles (not all 13
necessarily), confirm role-scoped rendering matches what `.claude/skills/verify`'s
manual script-based method already proved works, confirm Exit restores the
real `super_admin` session, and confirm both audit entries appear with
correct detail.

## Out of scope for this phase

- Direct role-to-role switching without returning to `super_admin` first.
- Any change to `/api/auth/session`, `/api/auth/login`, or the
  `STRICT_AUDIT_ROLES` login-path logic itself — this phase adds two new
  routes, it does not modify existing auth routes.
- Provisioning new demo-specific accounts (reuses the existing test
  accounts per role).
- Rate-limiting or environment-flag gating of the new routes.
