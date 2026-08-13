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

**New Firestore collection: `demoSessions/{token}`** — added by the
Security Amendment below, after the original marker-cookie design (which
held a raw UID directly) was found to be forgeable. One doc per active
demo view: `{ actorUid: string, targetUid: string, targetRole: RoleId,
createdAt: Timestamp }`, keyed by `token` — a cryptographically random
256-bit hex string (`crypto.randomBytes(32).toString('hex')`, Node's
CSPRNG, per this project's standing rule against `Math.random()` for any
security-sensitive value). Admin-SDK read/write only, `if false` rules,
same pattern as `config`. The `demoActorUid` cookie (renamed
`DEMO_ACTOR_COOKIE_NAME`/`__demo_actor`, unchanged name, changed meaning)
now holds this `token`, never a raw UID — see the Security Amendment for
why. The doc is deleted on every successful or rejected-for-cause `exit`
call (single-use), so a token cannot be replayed after its demo view ends.

## Security Amendment (added after Task 2's review, before merge)

**The original design in this section (§Routes, `exit`, steps 1-2) had a
real privilege-escalation hole, caught by the Task 2 whole-branch review,
not found during brainstorming.** The `demoActorUid` cookie, as originally
specified, held the real `super_admin`'s raw UID directly, and `exit`'s
only check was "does this UID's live claims currently say `super_admin`."
Because `httpOnly` only stops *JavaScript* from reading/writing a cookie —
it does nothing to stop an attacker from simply *sending* a cookie header
on a request they construct themselves — and because
`super_admin` UIDs are visible to several other roles (staff docs,
audit-log `actorUid`, messaging), this meant: **know any `super_admin`'s
UID, send one POST to `/api/auth/demo-view/exit` with a forged
`demoActorUid=<that-uid>` cookie and a junk session cookie (the
middleware only checks session-cookie *presence*, not validity — see
`middleware.ts`), and receive back a genuine `super_admin` session.** No
valid login of any kind was required. Full finding:
`.superpowers/sdd/2026-08-13-demo-access/task-2-report.md`'s fix-round
history and the review package at
`.superpowers/sdd/2026-08-13-demo-access/review-c84b9bc..d5e9f4a.diff`.

**Fix, approved by the user 2026-08-13 (the review's recommended option):**
replace the raw-UID cookie with the `demoSessions/{token}` server-side
record described above, plus one additional check `exit` did not
originally have:

- `exit` resolves `demoSessions/{token}` first. A missing/unknown token →
  400 (same status as "no cookie," since an unresolvable token is
  functionally identical to not being in a demo view).
- **New: `exit` requires the caller's own *current* session
  (`getSessionUser()`) to be non-null and its `uid` to equal the resolved
  doc's `targetUid`** — i.e., you must currently be logged in *as the demo
  account* to end its demo view. This is defense-in-depth on top of the
  token already being unguessable: even a leaked/logged token alone is
  insufficient without also holding a live session as that exact target
  account. Failure → 403, marker cookie cleared, demo session doc left
  intact — not because this makes the token retryable (it doesn't; the
  cookie holding it is gone in the same response — see the correction
  below), but because a session-mismatch is a pre-authorization rejection
  about the caller, not a decision about a real actor.
- The live-claims re-check on the *actor* (steps 2 in the original design)
  is unchanged in spirit — it still re-verifies `actorUid`'s current claims
  say `super_admin` before restoring — but now reads `actorUid` from the
  resolved `demoSessions` doc instead of trusting the cookie's raw value.
- **Both rejection paths (actor no longer `super_admin`, actor account
  deleted) now write a `demo_view_end` audit entry** with
  `details: { outcome: 'rejected', reason: ... }` — closing a gap where
  the original design left failed/probing `exit` attempts forensically
  silent, the same standard `/api/auth/session`'s H-1 fix already holds
  `login_failed` entries to.
- The `demoSessions` doc — and therefore the token — is deleted on every
  outcome that represents genuine cleanup (successful exit; actor no
  longer `super_admin`; actor account deleted), making a token strictly
  single-use. It is deliberately *not* deleted on the new
  session-mismatch rejection. **Correction, found by the final
  whole-branch review:** the original wording here claimed this let "a
  legitimate caller experiencing a transient failure... retry with the
  same token" — that is not actually true, since the marker cookie is
  cleared in that same response, so the caller has no way to present the
  token again. The doc is genuinely orphaned in this case, not retryable.
  The decision to leave it undeleted (rather than deleting on every
  rejection) stands on its own merits — a session-mismatch is a
  pre-authorization rejection about the *caller*, not a decision about a
  real actor, so it doesn't warrant the same cleanup-as-audit-signal
  treatment the two actor-verification failures below get — but the
  "retryable" justification was wrong and is tracked as part of the
  no-TTL tech debt this creates (an orphaned token accrues on every
  session-mismatch, not only on abandoned demo views).
- `demo_view_end`'s `details` now also carries `targetRole` (available for
  free once `demoSessions` records it), closing the original design's gap
  where the audit trail couldn't answer "which role was this `super_admin`
  viewing as."

**`mintSessionCookieForUid`, the start route's steps 1-5, and the general
"hardcoded `super_admin` check, `ASSIGNABLE_ROLES.super_admin` as the
target list" design are all unaffected by this amendment** — the hole was
specific to how `exit` resolved the acting identity, not to the start
route's authorization or the custom-token exchange mechanism itself. The
start route gains exactly one change: after minting the target's session,
it now also writes the `demoSessions/{token}` doc and sets `token` (not
`user.uid`) as the `demoActorUid` cookie's value.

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
6. **Superseded by the Security Amendment above** — this step originally
   set the second cookie to the real `super_admin`'s raw UID. The final
   design instead creates a `demoSessions/{token}` record (`actorUid`,
   `targetUid`, `targetRole`) and sets the second httpOnly cookie,
   `demoActorUid`, to that `token` — never a raw UID — same `maxAge`/
   `secure`/`sameSite` as the session cookie.
7. Write the `demo_view_start` audit entry.
8. Return 200; the client reloads to `/dashboard`.

**`POST /api/auth/demo-view/exit`** — return to the real account. **This
section reflects the final design after the Security Amendment above —
the original per-step design here was superseded before merge, see that
section for what changed and why.**

1. Read the `demoActorUid` cookie (now a `demoSessions` token, not a raw
   UID); 400 if absent.
2. Resolve `demoSessions/{token}`; 400 if the doc doesn't exist (unknown or
   already-consumed token — functionally identical to "not currently
   demo-viewing").
3. Require the caller's own current session (`getSessionUser()`) to be
   non-null and its `uid` to equal the resolved doc's `targetUid` — the
   caller must currently be logged in *as the demo account* to end its own
   demo view. Failure → 403, clear the `demoActorUid` cookie, leave the
   `demoSessions` doc intact (retry-able), no audit entry (this is a
   pre-authorization rejection, not a privilege-adjacent decision about a
   real actor).
4. Re-verify the resolved `actorUid`'s *current* custom claims still say
   `super_admin` — defends against restoring elevated access off a stale
   record if that account was demoted mid-session. **If this check fails
   (account no longer `super_admin`, or no longer exists): do not mint any
   session. Delete the `demoSessions` doc (genuine cleanup — the actor
   permanently lost the privilege that would ever let them exit
   successfully), clear the `demoActorUid` cookie, write a `demo_view_end`
   audit entry with `details: { outcome: 'rejected', reason: ...,
   targetRole }`, and return 403.**
5. Same mint → exchange → `createSessionCookie` → set-cookie sequence as
   the start route's steps 4-5, targeting the resolved `actorUid`.
6. Delete the `demoSessions` doc (single-use).
7. Clear the `demoActorUid` cookie.
8. Write the `demo_view_end` audit entry with `details: { outcome: 'ok',
   targetRole }`.
9. Return 200; the client reloads to `/dashboard`.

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
  marker cookie, deleting the `demoSessions` doc.
- `exit` with no `demoActorUid` cookie present → 400.
- `exit` with a real cookie value that doesn't resolve to a `demoSessions`
  doc → 400.
- **C-1 regression (added by the Security Amendment): `exit` with a real,
  valid `demoSessions` token but NO current session at all → 403, mints no
  session.** This is the exact escalation shape the security review
  demonstrated — a request with only a forged/leaked marker and no valid
  login must never succeed.
- **C-1 regression: `exit` with a real, valid token but a current session
  belonging to a *different* account (not the demo target) → 403, mints no
  session.**
- Both `demo_view_start` and `demo_view_end` audit entries are written
  with the correct `actorUid`/`targetUid`/`details`, including on both
  rejection paths of `exit` (not just the success path).
- Defensive re-check: if the resolved `actorUid`'s role has changed away
  from `super_admin` between start and exit, `exit` returns 403, mints no
  session, deletes the `demoSessions` doc, clears the marker cookie, and
  writes a rejected `demo_view_end` entry.
- Same, for the resolved `actorUid` account having been deleted entirely
  between start and exit.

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
