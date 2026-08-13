# Screen-Reader Verification Checklist

Real screen-reader announcement behavior — not just correct `role`/`aria-live`/
`aria-busy` attributes in the rendered DOM — has no verification path in the AI
environment this project is built in (no assistive-tech runtime available). Phases
38.5, 38.6, and 41 all confirmed the *attributes* are correct via direct code/DOM
inspection, and each left this exact gap open as a named, outstanding manual check.
This checklist is that check: run it with a real screen reader (NVDA on Windows,
VoiceOver on Mac, or similar) against the real running app.

Demo data is seeded and demo access is live, so every row below is reachable without
separate logins — sign in once as `super_admin`, use "View as…" to switch roles.

**What "pass" looks like:** you hear the described content/state change without having
to look at the screen to notice it happened. **What "fail" looks like:** silence (the
change happens but nothing is announced), or the wrong thing is announced (e.g. a
spinner icon with no accessible name).

| # | Where | Action | Listen for |
|---|---|---|---|
| 1 | Login (`/login`) | Submit with a wrong password | The error message is announced without needing to look at the screen |
| 2 | Staff create (`/staff/new`, as `super_admin`/`hr_admin`) | Fill the form, submit | The button's "Saving…" loading state is announced (Phase 41's fix made this an `sr-only` label alongside the spinner — confirm it actually announces, not just that the DOM node exists) |
| 3 | Role capability editor (`/roles` as `super_admin`) | Toggle a capability off for any role, click Save | The loading state announces; **reset the toggle after** so no demo override lingers |
| 4 | Role capability editor (`/roles` as `super_admin`) | Toggle a capability, then disconnect network briefly before clicking Save (or throttle to offline in dev tools) | The resulting error is announced, not just shown silently (Phase 39's fix added this error path specifically because it was previously silent) |
| 5 | Checkout quick-add (`/pos` as `cashier`/`branch_manager` → "Add customer" → "Quick add") | Submit with a phone number that already exists | The duplicate-phone error is announced |
| 6 | Checkout quick-add (same panel) | Submit a valid new customer | The loading state announces correctly — this button combines `loading` with `disabled`, the one call site Phase 41 flagged as needing separate verification from the others |
| 7 | Demo-view banner (any page, after starting a demo view via "View as…") | Just observe the banner appearing | "Viewing as [role] — demo view" is announced when it appears (it's `role="status"`), not only visible |
| 8 | Messaging thread (`/messages/[peerUid]` — pick any conversation from `/messages`) | Send a message | The new message announces via the live region without interrupting whatever you were doing (`aria-live="polite"`, not `"assertive"`) |
| 9 | Checkout success (`/pos`, complete a real sale) | Finish a checkout | The success toast is announced, not just shown-and-auto-dismissed before you'd notice |
| 10 | Customer picker focus trap (`/pos` → "Add customer") | Open the picker, Tab through it, close it | Focus audibly moves into the panel on open and Tab cycles only within it; on close, focus returns to the "Add customer" button (this exact case had a stale-focus-return bug fixed in Phase 38.4 — confirm the fix actually holds for a screen-reader user, not just visually) |
| 11 | Skip-to-content link (any page, press Tab once immediately after the page loads) | Just Tab once | The "Skip to content" link is the first thing announced, and activating it (Enter) moves focus/reading position past the nav |

## If anything fails

Note the row number, what you heard (or didn't), and what you expected. Each of these
traces back to a specific component (`Button.tsx`'s `sr-only` loading label, `Alert.tsx`'s
`role` prop, `DemoViewBanner`'s `role="status"`, `useFocusTrap.ts`, `ThreadView.tsx`'s
`aria-live` region, `NavShell.tsx`'s skip link) — a fix is localized to that one file,
scoped and reviewed the normal way once something's actually found.

## Out of scope for this checklist

Everything Phase 38.5's own sweep already confirmed has correct attributes across
Accounting/Payroll/Branches/Attendance/Seminars/Settings/Reports (13 gaps found and
fixed in that phase) — this list targets only the subset that specifically needs
behavioral confirmation beyond what code review already established.
