# Phase 43 — Pre-Production Blockers (C-1, H-5) — Completion Report

**Date:** 2026-08-08
**Plan:** `docs/superpowers/plans/2026-08-08-phase-43-preproduction-blockers.md`
**Executed via:** Subagent-Driven Development on `main` (fresh implementer + task reviewer per task, whole-branch review at the end). Ledger: `.superpowers/sdd/2026-08-08-phase-43-preproduction-blockers/progress.md` (git-ignored).
**Commits:** `ffbf01d..c6bc16d` — `2c9981f` (Task 1), `af5cf4d` (Task 2), `013b95f` (Task 3), `915ca60` (Task 4), `c6bc16d` (final-review fix wave).

## Context: why this is Phase 43, not 42

The external audit ran against `phase-41-baseline` (2026-08-06), *before* Phase 42 (Security Remediation) shipped. Reconciling the register against current `HEAD` found Phase 42 had already closed the audit's **C-2** (session rate-limit bypass), **C-3** (`next` advisories — now on 16.3.0, past the audit's 16.2.11 target), **H-1** (the ten `role === 'branch_manager'` sites + the `no-restricted-syntax` ESLint rule), **H-2** (attachment branch-scoping), and **H-4** (security headers + attachment MIME/disposition hardening). Only **C-1** and **H-5** from the pre-production tier remained genuinely open. Per the user's decision, the shipped security work keeps the name Phase 42 (to be tagged `phase-42-baseline`), and the remaining remediation is renumbered: **Phase 43 = C-1 + H-5**, Phase 44 = integrity/hardening (H-3, H-6, M-series), Phase 45 = scale/precision/coverage (M-2, L-series).

## What shipped

| Finding | What | Commit(s) |
|---|---|---|
| C-1 | `ASSIGNABLE_ROLES` role-identity authority map + `canAssignRole()`; enforced in `POST`/`PATCH /api/staff`; self-role-edit block | `2c9981f`, `af5cf4d`, `013b95f`, `c6bc16d` (fix round) |
| H-5 | Five org-wide client read rules closed to `if false`; dead `getFirebaseDb()` deleted | `915ca60`, `c6bc16d` (fix round) |

**C-1 — the escalation.** `POST /api/staff` returns the new account's temp password to its creator, so "assign role R" effectively means "the creator can sign in and gain R's capabilities." Before this phase, both `POST` and `PATCH /api/staff/[staffId]` guarded only against assigning `super_admin`; an `hr_admin` or `admin` (both hold `admin.staff.create` via `ADMIN_HR`) could create a `general_manager`/`doctor`/`finance_admin` account and sign into it, gaining clinical read, P&L, payroll, and org-wide reports in one un-exploited API call. The fix is `ASSIGNABLE_ROLES: Record<RoleId, RoleId[]>` — a **hardcoded role-identity map**, deliberately not a capability check, so a Phase 39 capability override can never re-open it (the same load-bearing convention CLAUDE.md's Phase 39 section requires the staff-route role guards to keep). `canAssignRole(user.role, body.role)` gates both routes; a self-role-edit block (`user.uid === staffId && body.role changes`) prevents self-escalation. The approved v1 membership: `super_admin` → all 13 non-super_admin; `general_manager` → branch_manager/finance_admin/cashier/inventory_manager/doctor/medical_secretary/protocol/nurse/lab_staff; `admin` → it_admin/cashier/inventory_manager; `hr_admin` → branch_manager/cashier/inventory_manager; every other role → `[]` (fail-closed — a role handed `admin.staff.create` via override still assigns no one). The whole-branch review confirmed the escalation is closed **transitively**: every role any assigner can create has an empty assign list, so the temp-password channel cannot be chained into a higher assigner — there is no two-hop path to `general_manager`/`super_admin` through these routes.

**H-5 — org-wide client reads.** `firestore.rules` granted `allow read: if request.auth != null` on `customers`, `products`, `services`, `suppliers`, and `settings` — so any authenticated account (a `lab_staff`, `it_admin`, etc.) could read every branch's customer/patient PII directly from the Firebase console. All five are now `allow read: if false` (Admin-SDK-only, matching every collection added since Phase 13). The unused `getFirebaseDb()` client-SDK export (and its `getFirestore` import) was deleted — confirmed unused across `src/` before removal — so no client Firestore read path exists to protect. `branches` (deliberately open) and the branch-scoped reads (`staff`/`departments`/`productStock`/`stockMovements`/`sales`) were left untouched, per the audit's own H-5 scope.

## Review process & the finding the whole-branch review caught

Each task passed its own spec+quality review (Task 1 clean; Tasks 2–4 clean; no per-task fix rounds needed). The **whole-branch review (Opus) then caught a Critical regression all four per-task reviews missed** — exactly the failure class this project's Phase 38.6 lesson names ("grep for *every* caller of the route before considering the bug closed"): the self-role-edit guard's predicate was "role is present in the body," but `StaffForm.tsx` sends `role` **unconditionally**, so a `super_admin`/`general_manager`/`hr_admin` editing only their own phone/department would have received a hard 403. The per-task integration test missed it because it sent a minimal `{ name }` body the real form never produces. Fixed with a one-word-tighter predicate (`&& body.role !== existing.role` — a same-value write is a no-op, never an escalation) plus a new regression test that PATCHes the exact full `StaffForm` payload shape at `self` and expects 200. Two Important findings were fixed in the same wave: the `ASSIGNABLE_ROLES` comment was rewritten to state the real invariant honestly (see below), and the pre-existing local `const ASSIGNABLE_ROLES` in `StaffForm.tsx`/`RoleReassignmentTable.tsx` was renamed to `SELECTABLE_ROLE_OPTIONS` to remove the name collision the new export introduced. Three Minors folded in (throw-safety `?? []`, per-test fixtures, quote-robust test assertion). Scoped re-review: all findings ADDRESSED, zero new breakage.

## Accepted residual, explicitly on record

- **`general_manager` can self-provision authoring roles.** Because `POST` hands the creator the temp password, GM assigning `doctor`/`finance_admin`/`lab_staff` lets GM reach `clinical.record.create`/`accounting.expense.create`/`clinical.lab.results.enter` — authoring capabilities GM lacks directly. This is an **accepted** consequence of the approved v1 map (a GM provisioning clinicians is the job; GM is already inside the clinical-read wall; every action is audited), confirmed at go-ahead. The `permissions.ts` comment now states this residual rather than claiming a wall the map doesn't hold.
- **PATCH authority keys on the target role only.** `hr_admin` can demote a `general_manager`/`doctor` to `cashier` (`canAssignRole('hr_admin','cashier')` is true). Verified **not** a hole: it grants no escalation, and `hr_admin` already holds `admin.staff.delete` over any non-super_admin (a shorter removal path). Recorded here as considered, not missed.

## Verification

- `npx tsc --noEmit` — clean.
- `npx eslint .` — 38 problems (34 errors, 4 warnings), byte-identical to the phase-42 baseline; **zero introduced by Phase 43** (all Phase 43 files lint clean; the H-1 `no-restricted-syntax` rule fires 0). The 34 errors are pre-existing debt (audit M-7, out of scope).
- `npm test` — **596/596 pass** (32 files), up from 574 at phase-42: +22 new Phase 43 tests (6 unit `assignableRoles` + 10 `staffAssignScoping` POST+PATCH incl. the full-payload regression + 6 `h5RulesHardening`), and the existing `staffRoleEdit` suite (6) still green (super_admin guards unchanged).
- `npm run build` deliberately NOT run as a gate — it fails environmentally on Google-Fonts-at-build-time (audit L-3, out of Phase 43 scope).

## Outstanding actions (not code — deliberately not done in this phase)

1. **Live verification** (controller + user, against real `erp-lfd`), the two negative tests the audit named, plus the regression the whole-branch review found:
   - C-1: real `hr_admin` `POST /api/staff` with `role: 'general_manager'` → 403 (was 201+temp-password); `admin`→`doctor` → 403; in-authority `hr_admin`→`cashier` → 201; self-role-edit via `PATCH` on own `staffId` → 403; **and** the regression case — `super_admin`/`hr_admin` editing their OWN name/contact (role unchanged in the payload) → 200.
   - H-5: a real low-privilege browser Firebase ID token doing `getFirestore().collection('customers').get()` from the console → permission denied (was the full collection); app itself unaffected (customer data still loads via Admin-SDK routes).
2. **`firebase deploy --only firestore:rules`** against `erp-lfd`. The `firestore.rules` change is **inert until deployed** — merging/committing does not close H-5 in production. The unit test proves the file text, not the deployed ruleset. Same shape as Phase 42's post-push Vercel spot-check: an explicit deploy-and-verify step.
3. **Tag `phase-43-baseline`** — only after live verification, pushed on explicit request (tag-on-request-only).

## New tech debt

- **TD-12** — the UI role pickers (`StaffForm.tsx`, `RoleReassignmentTable.tsx`) still list every non-super_admin role rather than narrowing to the acting viewer's `ASSIGNABLE_ROLES` set; server enforcement is correct, so an out-of-authority pick yields a clean 403, but the UI layer of this project's three-layer model is not yet aligned for C-1. Deferred deliberately (UI was out of Phase 43's server-side scope). The name-collision half of that finding was fixed in-phase (the rename).
- **H-5 boundary note** — with `getFirebaseDb()` gone, the `branches` open-read and the branch-scoped reads (`staff`/`departments`/`productStock`/`stockMovements`/`sales`) are now dead client paths too; tightening them further is a possible future hardening, explicitly out of the audit's H-5 scope. Not tracked as its own TD — recorded here.
