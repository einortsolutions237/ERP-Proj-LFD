# Phase 46 — Page Composition & Polish — Design

**Date:** 2026-08-16
**Follows:** Phase 45 (Frontend Theming Layer), tagged `phase-45-baseline`, commit `281d0b1`.
**Source register:** the user-authored "LFD ERP — Phase 46 Refinement Prompt" (pasted in-session,
2026-08-16), a screenshot-verified delta list (D-1 through D-19) comparing the live post-Phase-45
dashboard against a 3-page prototype. Cross-referenced against `docs/design/phase-46-candidates.md`
(the running log Phase 45 opened) and `docs/superpowers/plans/2026-08-14-phase-45-frontend-theming-completion.md`.

## Goal

Phase 45 re-themed every screen (palette, primitives, chrome) without changing page composition or
structure. Phase 46 closes the remaining visual distance to the prototype at the composition layer:
dashboard layout, page-header pattern, content width, shell (header/sidebar) polish, and the last
mechanical chrome holdouts (page-level tables that were never `DataTable`-adopted because Phase 45's
scope was literally "the 18 table *components*", not tables rendered inline in page files).

**Out of scope, explicitly:** POS split-pane + `CheckoutForm.tsx` split (D-13, deferred to Phase 47 —
see Locked Decisions below), the chart time-range toggle (D-14, flagged-only, needs a data-layer
change nobody has scoped), and the "open items from earlier phases" list below, which Phase 46 will
brush up against but must not silently absorb.

## Locked decisions (asked via AskUserQuestion, 2026-08-16 — do not re-ask, do not deviate)

| # | Decision | Answer | One-line rationale |
|---|---|---|---|
| D-1 | KPI row under capability gating | **Responsive reflow grid** | Simplest, never leaks a KPI a role can't see, no blind six-per-role design work required. |
| D-2 | Card tinting | **Drop the whole-card wash entirely** | Matches the prototype exactly; danger/warning states stay visible via icon-chip tone + value color. |
| D-9 | Content width | **Full-bleed on lists/reports/dashboard; narrow on forms** | Data-dense screens use the full viewport; forms keep a readable line length. Single change point, not 48 edits. |
| D-13 | POS split-pane | **Deferred to Phase 47** | `CheckoutForm.tsx` is this project's most protected file (payment/stock transaction logic, mandatory Opus review) — too much risk to fold into an otherwise presentation-only phase. |
| D-4a | Greeting style | **Time-aware greeting + display name** | Matches the prototype ("Good morning, Administrator" + date row). |
| D-4b | Header primary actions scope | **Dashboard-only for now** | Avoids inventing a primary action for ~48 other pages without dedicated design thought. |

## Condensed delta register, grouped by sub-phase

**46.0 — Mechanical consistency (unblocked, no decisions needed):**
- D-17 — 11 page-level tables still render raw `bg-mist/40` chrome instead of `DataTable`.
- D-6 (partial) — `NavShell.tsx`'s `max-w-[16rem] truncate` cuts `humanizeRole(user.role)` to "Sup…" for `super_admin`. Bug fix only; the avatar/dropdown redesign is 46.1.
- D-19 — `StatSummary` micro-labels are full sentences ("PRODUCTS AT OR BELOW REORDER THRESHOLD"); shorten per `phase-46-candidates.md` Task 10's list.

**46.1 — Shell polish (header + sidebar, no page files touched):**
- D-6 (remainder) — avatar + display name + Sign-out moved into a dropdown.
- D-7 — `BranchSwitcher.tsx` two-line treatment (org name / branch, pin icon), `max-w-[10rem]` truncation replaced.
- D-8 — `NotificationBell.tsx` badge: dot or "9+" cap instead of a raw loud count.
- D-10 — `Sidebar.tsx`'s "Menu" caption replaced by the product logo/wordmark (moved from `NavShell.tsx`'s header).
- D-11 — sidebar nav row density: apply the same `min-h-11 md:min-h-0 md:py-1.5` / `md:h-4 md:w-4` icon responsive pattern `Button` already uses, NOT flattened to a bare `h-9`.
- D-12 — `DemoViewControls.tsx`'s bare `<select>` restyled to match header chrome (still `super_admin`-only, still no permanent header real estate needed).

**46.2 — Dashboard composition (needs decisions 1–3, now locked):**
- D-1 — top-level KPI row using `StatSummary` (currently only used inside widgets), responsive reflow.
- D-2 — `DashboardCard.tsx` drops its `wash` prop application entirely.
- D-3 — `dashboard/page.tsx`'s `grid-cols-1 md:grid-cols-2` becomes an asymmetric `lg:grid-cols-3` / `lg:col-span-2` layout.
- D-4 — page header: time-aware greeting + display name, date row, branch as an accent link; two dashboard-only action buttons.
- D-5 — the two action buttons themselves (New Patient → `/customers` gated `crm.customer.create`; New Sale → `/pos` gated `pos.sale.create`).
- D-15 — optional capability-gated `action` slot added to `DashboardCard`.
- D-16 — low-stock rows adopt `TwoLineCell` (already exported, zero adopters) + a proportional progress bar.

**46.3 — Layout width (D-9, single change point):**
- Remove `max-w-*`/`mt-12` wrappers from list/report/dashboard pages (46 files use `mt-12`); keep them on forms. Implemented once, in the shared layout, not per-page.

**46.4 — Remaining polish:**
- D-18 — `EmptyState` adoption: page-level `<p>` spots and in-table spots (~20 total per `phase-46-candidates.md` Task 5's enumeration). A colspan-aware table variant doesn't exist yet — build it first.

**Explicitly out of scope (do not build):**
- D-13 — POS split-pane + `CheckoutForm.tsx` L-6 split → Phase 47.
- D-14 — chart time-range toggle (7D/30D/3M pills) → needs a data-layer change; flagged with a new tech-debt entry, not designed or built here.
- "Open items from earlier phases" (Phase 44.1's H-6/M-3/M-4/M-6/M-8/M-9/M-11/M-12, M-2's unbounded `GET /api/sales`, the H-2/M-5 attachment-upload half-fixes) — Phase 46 will touch adjacent files (tables, dashboard) but must not silently fix or absorb any of these. If a task's own file happens to also be one of these items' files, note it and leave it untouched unless the user explicitly re-scopes.

## Skills to invoke during implementation

The task list below tags each relevant task with which installed Claude Code skill(s) an implementer
should invoke (via the `Skill` tool) before finalizing that task's visual treatment. These are ambient
project skills already available — no installation needed, just deliberate use:

| Skill | Applies to | Why |
|---|---|---|
| `frontend-design` | 46.1 (shell polish), 46.2 (dashboard composition) | Load-bearing for the phase's actual point — closing a visual-distinctiveness gap against a prototype, not just a mechanical chrome swap. |
| `impeccable:impeccable` | 46.2 (dashboard composition), 46.4 (EmptyState adoption), the final whole-phase review | UX review/critique, visual hierarchy, spacing, accessibility, responsive behavior, empty states (its own named domain) — this project used it before in Phase 36. |
| `ui-ux-pro-max:ui-styling`, `ui-ux-pro-max:design-system` | 46.0, 46.1, 46.2, 46.4 — anywhere a task touches `DataTable`/`StatSummary`/`Badge`/`Card`/`EmptyState` styling | Component/token-level guidance matching this project's existing cva/Tailwind conventions. |
| `dataviz` | 46.2 — D-16 (low-stock progress bar) and D-1 (KPI row value/delta-line styling) | Chart/stat-tile/progress-bar design guidance, directly on-point for both deltas. |

Each relevant task below carries a one-line "invoke `<skill>`" note in its steps. These are invocation
reminders, not a rewrite of the skill's content into this plan — the implementer loads the skill itself
when it gets there.

## Standing constraints (copied verbatim from the source register — apply to every task)

- **Capability gating is load-bearing.** `navCapabilityGating.test.ts` must keep passing. Any new KPI,
  action button, or panel must be gated the same way existing widgets are — never render a control the
  role cannot use.
- **Do not regress the density decision.** `min-h-11` at every breakpoint on POS, clinical, and
  attendance; `min-h-11 md:h-8` elsewhere. `size="touch"` is used at 50 call sites — do not strip it.
  **`text-[10px]` remains rejected**; `text-xs` (12px) is the floor even though the prototype uses 10px
  for KPI micro-labels and badges.
- **Do not regress contrast.** `colorContrast.test.ts` reads `globals.css` and enforces 4.5:1. Any new
  colour must pass. The `-light` families carry paired `-foreground` tokens — use the pair, never a
  light background with a bright foreground.
- **Do not reintroduce external assets.** No `firebasestorage` URLs. The Phase 42 CSP will block them.
- **Preserve `loading`/`aria-busy`/spinner on `Button`** and the `success` variant (live in
  `CheckoutForm`).
- **Add a regression test for every invariant introduced** (standing rule).
- **Verify with `npx tsc --noEmit`, `npx eslint src` (see note below), `npm test`, and `npm run build`.**
  All four are green at this baseline; leave them green. `npm test` runs `firebase emulators:exec`
  (needs a JRE on PATH) around `vitest run` — 694/694 passed at the Phase 45 completion report.
  **Known pre-existing gap, not this phase's to fix:** bare `eslint .` / `npm run lint` currently reports
  ~13,900 problems because `eslint.config.mjs`'s `globalIgnores` doesn't exclude `functions/lib/**`
  (compiled JS output) or a stray `.claude/worktrees/**` nested checkout. Scoped to `src/` (`npx eslint
  src`), the real count is 0. Use the scoped command for verification; don't attempt to fix the ignore
  gap as part of this phase unless the user asks.
- **Screenshots are the acceptance artefact.** Before assuming `mcp__claude-in-chrome__*` browser
  automation is usable in this environment, check — this project's history is 5+ consecutive failures
  (`resize_window` reporting success without changing the rendered viewport; general browser automation
  unreachable across many phases; most recently Phase 38.6). If still blocked, produce a written
  per-route checklist instead and say so plainly — do not claim visual verification that wasn't
  performed.

## Verified against the register at design time

- `docs/design/phase-46-candidates.md` and the Phase 45 completion report both confirmed present and
  accurate — the three items they flag as "blocked on a decision" (dashboard grid vs. gating, POS
  split-pane, detail/wizard archetypes) match D-1/D-13/(D-3's underlying cause) exactly.
- `grep -rl "bg-mist/40" src/app` returns 12 files, not 11 — the 12th, `expenses/new/AttachReceiptForm.tsx`,
  is a **false positive**: its one `bg-mist/40` is a button `hover:` class, not a table. The register's
  count of 11 tables is confirmed accurate.
- `customers/[id]/page.tsx` contains **two** separate `bg-mist/40` tables in the same file (Purchase
  History around line 173, and a second inline table around line 228) — both migrate together as part
  of that file's single task step.
- Raw `<button>` count outside `components/ui/Button.tsx`: **1** — consistent with the "75 migrated, 1
  remaining" end state the completion report claims.
- `npx tsc --noEmit`: clean. `npx eslint src`: 0 problems. `npx vitest run` (bypassing the emulator
  wrapper): 517 passed / 4 failed (all `ECONNREFUSED 127.0.0.1:8080` — emulator not running in this
  check, not a code regression) / 173 skipped — consistent with the wrapped `npm test`'s 694/694.

## File-structure map (files this phase touches)

- `src/components/ui/DataTable.tsx` — add a colspan-aware `EmptyStateRow` (or similar) for 46.4; no
  change needed for 46.0 (the primitive already supports arbitrary children).
- `src/components/ui/EmptyState.tsx` — unchanged (page-level `<p>` adoptions use it as-is).
- `src/components/dashboard/DashboardCard.tsx` — D-2 (drop wash), D-15 (action slot).
- `src/app/(dashboard)/dashboard/page.tsx` — D-1, D-3, D-4, D-5, D-16.
- `src/components/dashboard/LowStockWidget.tsx` — D-16 (read before editing; not yet read at design time).
- `src/components/layout/NavShell.tsx` — D-6.
- `src/components/layout/BranchSwitcher.tsx` — D-7.
- `src/components/notifications/NotificationBell.tsx` — D-8.
- `src/components/layout/Sidebar.tsx` — D-10, D-11.
- `src/components/layout/DemoViewControls.tsx` — D-12.
- `src/app/(dashboard)/layout.tsx` — D-9 (single change point).
- 11 page files for D-17 (see plan Task 46.0.2 for the full list).
- ~20 page/table files for D-18 (see `phase-46-candidates.md` Task 5's enumeration, reproduced in plan Task 46.4).

## Open items from earlier phases — Phase 46 will brush against, must not silently absorb

- **Phase 44.1 never ran.** H-6, M-3, M-4, M-6, M-8, M-9, M-11, M-12 remain open; `functions/` is still
  byte-identical to the phase-41 baseline (notification recipient drift is live: `admin` receives
  per-branch stock levels it cannot see in the app; `general_manager` is never told about leave requests
  it can approve). Independent of Phase 46.
- **M-2 (unbounded queries) is still open.** `GET /api/sales` returns every sale ever recorded. If any
  46.x task adds a table footer, pagination control, or "View All" destination (D-15's action slot is
  the likely site), that decision interacts with rollups-vs-pagination — flag it in that task's PR
  description rather than silently designing around it.
- **Two H-2/M-5 half-fixes remain:** the attachment upload route still has no branch scoping, and
  `storagePath` is still built from raw `file.name`. Not touched by this phase.
