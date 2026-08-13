# Final Polish — Verification Checklists

**Date:** 2026-08-13
**Status:** Approved (brainstorming session)
**Program context:** last step of the "user-testing-ready" initiative
(demo-data, responsiveness, and demo access are all already shipped and
deployed). "Final polish" was scoped, with the user, to mean: close the
two outstanding manual-verification gaps this project has carried since
Phase 38.4/38.5 — the mobile-responsive walkthrough and real
screen-reader announcement behavior. Neither is closeable by automation
in this environment (`resize_window` has failed identically across five
prior phases; there is no assistive-tech runtime available here), so both
close by the user running a real device/real screen reader against the
checklists this phase produces, with fixes handled through this project's
normal plan+review cycle if anything is found.

## Scope

Two deliverables, both plain checklists, no code:

1. **Refresh** `docs/superpowers/plans/2026-08-13-responsive-rollout-mobile-checklist.md`
   — it predates the demo-access feature, so it's missing that surface,
   and it can now point at demo-view itself as the way to reach every
   role instead of separate logins.
2. **Create** a new screen-reader verification checklist — none exists
   today. Scope is the specific triggers Phase 38.5/41 already named as
   "needs a real screen reader, not just correct attributes," plus the
   feature built since (demo-view), not a re-derivation of every ARIA
   attribute those phases already reviewed.

No plan/SDD cycle for this step — there's no code being written. If
either walkthrough finds a real bug, that fix gets its own scoped
plan+review when it happens.

## Mobile checklist refresh

Add one new row to the existing table (same format as its siblings):

| Screen | URL | Role to reach it |
|---|---|---|
| Demo-view controls (dropdown + banner) | any page, `super_admin` | super_admin |

Update the intro paragraph to note: since demo access shipped, every role
in the table is reachable via the "View as…" dropdown from a single
`super_admin` session — no separate login/token-mint needed for this
walkthrough. Keep everything else in the file as-is; it was reviewed
correct at the time it was written and nothing since has touched those
screens' responsive behavior.

## Screen-reader checklist (new file)

`docs/superpowers/plans/2026-08-13-screen-reader-verification-checklist.md`.
Same structure as the mobile checklist: a short intro explaining why this
needs a real screen reader (NVDA, VoiceOver, or similar — the AI
environment has no assistive-tech runtime to verify actual announcement
behavior, only that the correct `role`/`aria-live`/`aria-busy` attributes
are present in the rendered DOM, which prior phases already confirmed),
then a table of concrete triggers:

- **Login** (`/login`) — submit with a wrong password; confirm the error
  is announced without requiring the user to visually notice it.
- **Staff create** (`/staff/new`) — submit; confirm the loading state
  ("Saving…") is announced, not silently replaced by a spinner icon
  (Phase 41's `sr-only` fix — confirm the announcement actually fires,
  not just that the DOM node exists).
- **Role capability editor** (`/roles` as `super_admin`) — toggle a
  capability, Save; confirm both the loading state and a forced failure
  (e.g. disconnect network briefly) are announced.
- **Checkout quick-add** (`/pos` as `cashier`/`branch_manager`, "Add
  customer" → "Quick add") — submit with a duplicate phone number;
  confirm the error announces, and confirm the loading state announces
  correctly given this button also uses `disabled`.
- **Demo-view banner** (any page, mid demo-view) — confirm the banner
  text ("Viewing as X — demo view") is announced when it appears
  (`role="status"`), not just visually shown.
- **Messaging thread** (`/messages/[peerUid]`) — send a message; confirm
  new messages announce via the `aria-live="polite"` region without
  interrupting whatever the user was doing.
- **Checkout success toast** (`/pos`, complete a sale) — confirm the
  toast is announced, not just visually shown and auto-dismissed.
- **Customer picker focus trap** (`/pos`, "Add customer") — open it,
  confirm focus moves into the panel and Tab cycles within it; close it,
  confirm focus returns audibly/logically to the trigger button (the
  Phase 38.3 bug this hook fixed was exactly a stale-focus-return case).
- **Skip-to-content link** (any page, first Tab press after load) —
  confirm it's announced and activates correctly before the rest of the
  nav.

## Out of scope

- Any item Phase 38.5's own sweep already covered and closed (the 13
  gaps across Accounting/Payroll/Branches/Attendance/Seminars/Settings/
  Reports) — those have correct attributes, confirmed by that phase's
  reviewer; this checklist targets only the subset that specifically
  needs *behavioral*, not attribute-level, confirmation.
- Any code change. Findings from either walkthrough become their own
  scoped fix, planned and reviewed the normal way.
