# Phase 45 — Front-End Theming Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-theme the entire ERP front end to the visual language of the uploaded design sample (`lfd-erp-front-end-design`[https://github.com/maximfc/LFD-Front-End-Repo]) — emerald/violet palette, denser desktop scale, collapsible grouped sidebar, header search and branch switcher, `lucide-react` iconography — by changing **tokens and shared components only**. No page composition is redesigned in this phase. No data path, capability gate, or API route changes.

**Architecture:** The sample and the ERP already share the same Tailwind v4 `@theme` token *vocabulary* (`marine`, `brass`, `ink`, `paper`, `surface`, `mist`, `slate`, plus status colours) and font stack, so class names in the sample already resolve against the ERP's theme. That makes the palette a value swap that re-skins all 107 token-referencing files at once.

The second lever is the ERP's component factoring, which is better than it first appears: **18 named table components** and **35 form-bearing components** absorb the presentation for most of the app, and **20 of 49 pages are thin wrappers under 40 lines**. Restyling shared components therefore reaches far more of the UI than restyling pages would. This phase deliberately exploits that and stops where it stops.

**Tech Stack:** Next.js App Router (RSC + client components), Tailwind CSS v4 `@theme`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, existing Vitest unit suite (`colorContrast.test.ts` and `designTokens.test.ts` gate this phase directly).

---

## Go-ahead decisions (CONFIRMED 2026-08-13) — BINDING

These supersede the "to confirm at go-ahead" alternatives below. Where a task text and this section disagree, this section wins.

1. **Palette — corrected values (all pairings ≥4.5:1 WCAG AA):**
   - `marine` = `#047857`
   - `brass` = `#7C3AED`
   - `ink` = `#061732` (keep)
   - `paper` = `#F9FAFB` (keep)
   - `surface` = `#FFFFFF` (keep)
   - `mist` = `#E5E7EB` (keep)
   - `slate` = `#475569` (keep)
   - `success` = `#166534` — **forest green, kept distinct from marine** (decision 1.1: forest, NOT the emerald collision)
   - `warning` = `#A35207`
   - `danger` = `#C62B2B`
   - `info` = `#1D4ED8`
2. **`-light` badge family: ADOPT** with darkened foregrounds (decision 1.2: adopt). Every `-light` bg+fg pairing must pass 4.5:1 (e.g. `#166534` on `#dcfce7` = 6.49, `#C62B2B` on `#fee2e2` = 4.55).
3. **Density split: as tabled (decision 2).** `min-h-11 md:h-8` for mouse-driven/info-dense screens (reports, staff, settings, audit log, suppliers, departments, branches); `min-h-11` at **every** breakpoint for POS, clinical intake, lab results, attendance. `text-xs` (12px) is the floor — `text-[10px]` is rejected. Provide a `size="touch"` Button variant that opts out of the desktop shrink.
4. **Sidebar nav: 5-group** (decision 3): OVERVIEW / CARE / OPERATIONS / COMMERCE / ADMINISTRATION per the grouping table. COMMERCE carries 7 links — accepted.
5. **`DataTable` adoption: all 18 table components** adopt the chrome primitive (decision 4). Chrome only — column definitions and cell content stay untouched.
6. **Task 4 scope correction (VERIFIED against repo):** Task 4's 9-item file list is INCOMPLETE. `.toFixed(2)` appears 59× across 13 files. Task 4 = "migrate every **monetary** `.toFixed(2)` site to `formatCurrency`, verified file-by-file", which additionally includes `pos/sales/[id]/page.tsx` (13 sites — largest cluster), `ProductTable.tsx`, `ServiceTable.tsx`, and `customers/[id]/page.tsx`. Non-monetary `toFixed` (percentages, quantities) stays — check each site.

---

## Scope boundary — read this before starting

The design sample is **3 pages and 1,086 lines**. The ERP is **49 pages and ~12,000 lines** of front end. The sample designs Dashboard, Customers, and POS; it says nothing about the other 46 pages, and it contains **one** table and **three** bare inputs (all identical search boxes).

**Phase 45 therefore delivers a correctly-themed application, not a page-by-page reproduction of the sample.**

**In scope:**
- Token values, radii, shadows, the `-light` family
- `Button`, `Badge`, `Card`, `Input`, `PageHeader`, `StatSummary`, `Alert`, `FormSection`
- A single `DataTable` primitive, adopted by all 18 existing table components
- Sidebar and header shell
- Currency formatting, fonts, icon library, lint baseline

**Explicitly out of scope — deferred to Phase 46:**
- Redesigning the dashboard widget grid to match the sample's fixed 4-section layout
- Rebuilding POS as the sample's split-pane catalog/cart
- Any per-page layout change: new sections, reordered content, changed information hierarchy
- Detail-page and wizard archetypes
- Anything requiring a judgment call about what a page *should show*

**The test for whether a change belongs in Phase 45:** if it can be made in a shared component and every consumer improves, it's in. If it requires deciding what a specific page should look like, it's Phase 46. When a task feels like it needs an opinion about a page, stop and note it in `docs/design/phase-46-candidates.md` rather than improvising — that file is a deliverable of this phase.

---

## Global Constraints

- **No data-layer changes.** Touches `src/components/**`, `src/app/globals.css`, `src/app/layout.tsx`, `package.json`, and page files only where a shared component's props change. Must not touch `src/lib/auth/**`, `src/app/api/**`, `firestore.rules`, or `functions/**`.
- **Capability gating is load-bearing and must survive verbatim.** `Sidebar.tsx` filters every nav link through `hasEffectiveCapability(...)`. The sample's nav is a flat unfiltered array — a *visual* reference only. Porting it literally would show a `nurse` links to Payroll and Audit Log. Preserve the filter, the `Capability | Capability[]` union handling, and the empty-group-hiding behaviour.
- **WCAG AA (4.5:1) is enforced by an existing test.** `tests/unit/colorContrast.test.ts` reads `globals.css` and asserts contrast. Every colour in the sample fails it. The corrected palette in Task 1/Go-ahead decisions is pre-verified — do not substitute the sample's raw hex values.
- **`min-h-11` (44px) stays on touch-first surfaces.** See design decision 2.
- **Add a regression test for every invariant introduced** (project standing rule).
- **Verify with `npx tsc --noEmit`, `npx eslint .`, and `npm test`.** Do not gate on `npm run build` until Task 9/11 lands (audit finding L-3). `npm test` needs the JRE on PATH for the Firestore emulator.
- **Clear M-7 first (Task 0).** 8 lint errors, 6 of them `set-state-in-effect` in files this phase churns heavily. Fixing them mid-redesign means chasing a moving target.
- **Phase 44.1 can run in parallel.** Its scope (`csv.ts`, `rate-limit.ts`, validation, `functions/`) has no overlap except M-7, which Task 0 claims — Phase 44.1 should drop it.
- **Do not port anything from the sample's `src/pages/`.** Vite + react-router + client-only + mock data. Visual specification only.

---

## ⚠️ Design decisions (original text — see Go-ahead decisions above for the CONFIRMED resolution)

### 1. The corrected palette (most important review item)

Every status colour in the sample fails WCAG AA, including `bg-marine text-white` on the primary button (3.77:1). Below is the proposed correction — same visual character, contrast-verified. **Minimum across every pairing is 4.55:1.**

| Token | Sample | **Proposed** | Current ERP | On paper | On `/10` | White-on |
|---|---|---|---|---|---|---|
| `marine` | `#059669` ✗3.77 | **`#047857`** | `#0f5c66` | 5.25 | 4.78 | **5.48** |
| `brass` | `#8B5CF6` ✗4.05 | **`#7C3AED`** | `#c08a28` | 5.45 | 4.91 | 5.70 |
| `ink` | `#061732` | **`#061732`** keep | `#0f172a` | 17.08 | — | — |
| `paper` | `#F9FAFB` | **`#F9FAFB`** keep | `#f8fafc` | — | — | — |
| `surface` | `#FFFFFF` | **`#FFFFFF`** keep | `#ffffff` | — | — | — |
| `mist` | `#E5E7EB` | **`#E5E7EB`** keep | `#e2e8f0` | — | — | — |
| `slate` | `#475569` | **`#475569`** identical | `#475569` | 7.25 | — | — |
| `success` | `#059669` ✗3.61 | **`#166534`** keep current | `#166534` | 6.82 | 6.14 | 7.13 |
| `warning` | `#f59e0b` ✗2.06 | **`#A35207`** | `#92400e` | 5.33 | 4.86 | 5.57 |
| `danger` | `#ef4444` ✗3.60 | **`#C62B2B`** | `#991b1b` | 5.31 | 4.76 | 5.55 |
| `info` | `#3b82f6` ✗3.52 | **`#1D4ED8`** | `#2563eb` | 6.41 | 5.72 | 6.70 |

**Three judgment calls (RESOLVED in Go-ahead decisions):** 1.1 → forest `#166534`; 1.2 → adopt `-light` with darkened fg; 1.3 → `warning` = `#A35207` (text-safe; if bright amber ever wanted it must be `bg-warning-light text-ink` fill only).

### 2. Density vs touch targets — RESOLVED: split as tabled.

| Surface | Control height | Rationale |
|---|---|---|
| Reports, staff, settings, audit log, suppliers, departments, branches | `min-h-11 md:h-8` | Mouse-driven, information-dense |
| **POS, clinical intake, lab results, attendance** | `min-h-11` at every breakpoint | Tablet/touch in a clinic; 32px is a real regression for a cashier |

One responsive class on `Button`, plus a `size="touch"` variant opting out of the desktop shrink. **`text-[10px]` is rejected** — `text-xs` (12px) is the floor.

### 3. Sidebar nav regrouping — RESOLVED: 5-group.

| Sample group | ERP links folded in |
|---|---|
| OVERVIEW | Dashboard, Messages |
| CARE | Customers, Appointments, Seminars, Intake Questionnaire, Pending Lab Orders |
| OPERATIONS | Products, Services, Suppliers, Stock, My Leave, Review Leave, Attendance |
| COMMERCE | Checkout, Sales Log, Expenses, P&L, Payroll, Sales Report, Stock Report |
| ADMINISTRATION | Staff, Roles, Departments, Branches, Settings, Audit Log |

### 4. `DataTable` adoption breadth — RESOLVED: all 18 adopt.

There are 18 table components. A single primitive restyles all 18 at once — this is the highest-leverage task in the phase. All 18 adopt `DataTable` for chrome (header fill, dividers, hover, cell padding, alignment) while keeping their own column definitions and cell content untouched.

---

## File Structure

```
src/
  app/
    globals.css                      MODIFIED  token values, -light family, radii
    layout.tsx                       MODIFIED  self-hosted fonts (L-3)
  components/
    ui/
      Button.tsx                     REWRITTEN cva variants + size="touch"
      Badge.tsx                      REWRITTEN cva, -light tones
      Card.tsx                       REWRITTEN sample radius/shadow
      Input.tsx                      NEW       extracted from repeated field markup
      DataTable.tsx                  NEW       table chrome primitive
      EmptyState.tsx                 NEW       shared empty treatment
      PageHeader.tsx                 MODIFIED  sample title/description rhythm
      StatSummary.tsx                MODIFIED  sample KPI card treatment
      Alert.tsx, FormSection.tsx     MODIFIED  token/density pass
      ToastProvider.tsx              MODIFIED  token pass only
    layout/
      Sidebar.tsx                    REWRITTEN collapsible, lucide, regrouped
      NavShell.tsx                   REWRITTEN 48px header, search, branch switcher
      HeaderSearch.tsx               NEW
      BranchSwitcher.tsx             NEW
    **/[18 table components]         MODIFIED  adopt DataTable chrome only
  lib/
    format.ts                        NEW       formatCurrency (fixes L-1)
    cn.ts                            NEW       clsx + tailwind-merge
public/fonts/                        NEW       Inter + JetBrains Mono woff2 (L-3)
docs/design/
  reference/                         NEW       sample screenshots, committed
  phase-46-candidates.md             NEW       running log of deferred page work
tests/unit/
  colorContrast.test.ts              MODIFIED  extend to marine/brass/info/-light
  designTokens.test.ts               MODIFIED  assert -light family
  formatCurrency.test.ts             NEW
  navCapabilityGating.test.ts        NEW       regression: every nav link gated
```

---

## Tasks

### Task 0 — Clear the lint baseline (prerequisite)

- [ ] Fix the 6 `react-hooks/set-state-in-effect` errors in `useOnlineStatus.ts`, `AttendanceWidget.tsx`, `ThreadView.tsx`, `NotificationBell.tsx`, `CheckoutForm.tsx`, `CategoryBarChart.tsx`, `RankedBarChart.tsx` — derive during render or move to an event handler; do not suppress.
- [ ] Fix `react/no-unescaped-entities` in `(dashboard)/dashboard/page.tsx:56`.
- [ ] Clear the 4 unused-variable warnings.
- [ ] Add `npm run lint` to CI as a gate (closes audit finding **M-7**).
- [ ] **Verify:** `npx eslint .` exits clean.

### Task 1 — Capture the visual reference

- [ ] `npm install && npm run build` the design sample in a scratch directory.
- [ ] Screenshot all three pages at 1440px and 1024px; commit to `docs/design/reference/`.
- [ ] Create `docs/design/phase-46-candidates.md` with the three known entries: dashboard widget grid vs the sample's fixed sections, POS split-pane, and detail/wizard archetypes.
- [ ] **Verify:** reference images committed and viewable. Every later task compares against these rather than re-reading the sample's JSX.

> Note: the sample uses `animate-in fade-in duration-500` on 3 pages but never installs `tailwindcss-animate` — those classes are no-ops in the sample too. Screenshots will not show motion; that is correct, not a capture error.

### Task 2 — Tokens

- [ ] Replace the `@theme inline` values in `globals.css` with the confirmed palette (see Go-ahead decisions). Keep every existing token *name* — the swap works precisely because names are shared.
- [ ] Add the `-light` family (confirmed).
- [ ] Keep `--radius-card`, `--radius-control`, `--radius-badge` and the three shadow tokens (`designTokens.test.ts` asserts them); retune to the sample (`--radius-card: 0.75rem`, shadow `0 1px 4px -1px rgb(6 23 50 / 0.05)`).
- [ ] Add the `scrollbar-hide` utility from the sample.
- [ ] Extend `colorContrast.test.ts` to cover `marine`, `brass`, `info`, and each `-light` pairing.
- [ ] **Verify:** `npm test` green; the app visibly re-skins with no component edits yet. Screenshot and compare against Task 1's reference.

### Task 3 — Utilities and dependencies

- [ ] Add `clsx`, `tailwind-merge`, `class-variance-authority`, `lucide-react`. Do **not** add `@google/genai`, `express`, `dotenv`, `framer-motion`, or `motion` — all in the sample's `package.json` with zero imports in its `src/`.
- [ ] Create `src/lib/cn.ts` (`twMerge(clsx(...))`).
- [ ] Create `src/lib/format.ts` with `formatCurrency` using `Intl.NumberFormat('fr-CM', { style: 'currency', currency: 'XAF', maximumFractionDigits: 0 })`.
- [ ] Add `tests/unit/formatCurrency.test.ts`.
- [ ] **Verify:** `npx tsc --noEmit` clean.

### Task 4 — Currency migration (closes L-1)

- [ ] Replace ALL monetary `.toFixed(2)` sites with `formatCurrency`, verified file-by-file (see Go-ahead decision 6 — supersedes the original 9-item list). Known files: `SalesTable`, `CheckoutForm`, `QueuedSaleReceipt`, `QueueStatusIndicator`, `reports/sales`, `reports/pnl`, `reports/inventory`, `expenses`, `payroll`, **`pos/sales/[id]/page.tsx`, `ProductTable`, `ServiceTable`, `customers/[id]/page.tsx`**.
- [ ] Non-monetary `toFixed` (percentages, quantities) stays — check each.
- [ ] **Verify:** no `FCFA`/currency string renders with a decimal point anywhere.

### Task 5 — UI primitives

- [ ] Rewrite `Button.tsx` on `cva`: variants `default | destructive | outline | secondary | ghost | link`, sizes `default | sm | lg | icon | touch`. **Preserve the `loading` prop, `aria-busy`, and the spinner** — Phase 41 accessibility features the sample lacks.
- [ ] Codemod the 25 consumers from the old variant names (`primary`/`secondary`/`ghost`/`danger`/`success`) in one commit; do not leave two vocabularies live.
- [ ] Rewrite `Badge.tsx` on `cva` with `-light` tones; keep `BadgeTone` as an alias.
- [ ] Rewrite `Card.tsx` to `rounded-xl border-mist` + subtle shadow, exporting the full sample set.
- [ ] Extract `Input.tsx` from repeated inline field markup.
- [ ] Add `EmptyState.tsx` (5 pages currently hand-roll one).
- [ ] **Verify:** `npm test` green; spot-check that `loading` still renders the spinner.

### Task 6 — `DataTable` primitive (highest leverage)

- [ ] Build `DataTable.tsx` from the sample's Customers table: `bg-slate/5` header with `border-y border-mist`, `divide-y divide-mist` body, `hover:bg-slate/5` rows, `px-4 py-2` cells, right-aligned actions column, and a two-line cell helper (primary label + `font-mono` sub-label, per the sample's name+ID treatment at `text-xs`, not `text-[10px]`).
- [ ] Adopt across the 18 table components (all, per decision 4). **Chrome only — column definitions and cell content stay exactly as they are.** If a table needs its columns rethought, log it in `phase-46-candidates.md` and move on.
- [ ] **Verify:** all 18 render with identical chrome; no column or data change anywhere.

### Task 7 — Sidebar

- [ ] Rewrite `Sidebar.tsx`: collapsible (220px ↔ 64px), active-item left rail (`w-1 h-5 bg-marine rounded-r-full`), `bg-marine/10 text-marine` active state, group headings `text-xs` uppercase tracking-widest.
- [ ] Replace the ~30 hand-rolled SVG icons with `lucide-react`.
- [ ] Apply the confirmed 5-group regrouping. **Keep `hasEffectiveCapability` filtering and empty-group hiding exactly as-is.**
- [ ] Persist collapsed state in a cookie, not `localStorage` — must survive SSR without a flash.
- [ ] Add `tests/unit/navCapabilityGating.test.ts` asserting every nav link declares a capability and the filter is applied.
- [ ] **Verify:** log in as `nurse`; Payroll, Audit Log, and Settings absent.

### Task 8 — Header

- [ ] Rewrite the `NavShell.tsx` header to 48px, `border-b border-mist bg-surface sticky top-0`.
- [ ] Add `HeaderSearch.tsx` — client component, `⌘K`/`Ctrl+K`, searching customers, products, sales through **existing** API routes. If no suitable route exists, ship the input disabled with a tooltip rather than adding an API in this phase.
- [ ] Add `BranchSwitcher.tsx` reading the current session branch. For branch-locked roles it renders as a **static label, not a control** — `isBranchLocked(role)` decides. No branch-switching API.
- [ ] Self-host the logo in `public/` — the sample points at `firebasestorage.googleapis.com/.../jo-accessories-44ffa/...`, an unrelated Firebase project and an external image your Phase 42 CSP would block.
- [ ] Keep `QueueStatusIndicator` and its existing role check.
- [ ] **Verify:** CSP report-only console shows no new violations.

### Task 9 — Button consolidation

- [ ] Migrate the 59 raw `<button>` elements outside `components/ui/` onto the primitive. Tedious, and the thing that makes Phase 46 and every later restyle cheap.
- [ ] Add an ESLint rule banning raw `<button>` in `src/components/**` and `src/app/**` outside `components/ui/`.
- [ ] **Verify:** `npx eslint .` clean with the rule active.

### Task 10 — Density sweep (mechanical only)

- [ ] Apply the Task-1 density decision through the **shared primitives and the 18 table components** — not by editing pages individually.
- [ ] Restyle `StatSummary` to the sample's KPI card (uppercase micro-label, icon chip, value, delta line) at `text-xs`.
- [ ] Apply the token/spacing pass to the 8 dashboard widgets **without changing the grid or which widgets appear** — the widget-grid redesign is Phase 46.
- [ ] Any page needing a layout change to look right → log in `phase-46-candidates.md`, do not change it.
- [ ] **Verify:** every interactive element on `/pos` and clinical routes measures ≥44px at every breakpoint.

### Task 11 — Fonts and close-out (closes L-3)

- [ ] Replace `next/font/google` in `layout.tsx` with `next/font/local`; commit Inter and JetBrains Mono woff2 to `public/fonts/`.
- [ ] **Verify:** `npm run build` succeeds offline — the first time this gate has been usable since the audit.
- [ ] Screenshot the re-themed app across all 49 routes at 1440px into `docs/design/current/`. This is Phase 46's input.
- [ ] Write the completion document; update `CLAUDE.md` with a Phase 45 prose section (token table, density split rationale, nav regrouping); add tech-debt entries; tag `phase-45-baseline`.

---

## What Phase 45 will and won't look like when done

**Will:** correct palette everywhere, contrast-safe; consistent buttons, badges, cards, inputs, empty states; all 18 tables sharing one visual language; the sample's sidebar and header; FCFA rendering correctly; `lucide-react` icons; a working offline build.

**Won't:** the sample's dashboard composition, the sample's POS split-pane, or bespoke layouts for detail pages and wizards. Those pages will be *correctly themed* but structurally unchanged. Phase 46 handles page-level design.
