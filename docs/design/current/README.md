# Phase 45 current-state capture — the re-themed ERP

This directory is the intended home for **1440px screenshots of the re-themed LFD ERP across all
49 routes**, captured after Phase 45's theming work shipped. Those screenshots are **Phase 46's
input** — the raw material for the page-composition work Phase 45 deliberately left out of scope
(dashboard grid, POS split-pane, detail-page and wizard layouts).

> **Pixel screenshots deferred (environment limitation).** Driving a real browser and capturing
> viewport-accurate screenshots has no working path in this environment. This is the same
> `resize_window` / browser-automation gap this project has hit and honestly logged repeatedly
> (Phases 24, 36, 38, and every subsequent screenshot/responsive item). The `next/font/local`
> offline build now succeeds (see Task 11 completion doc), so a local `next dev` server *can* be
> driven manually to produce these images — but the automated capture itself is still
> environment-blocked, so the 49-route/1440px capture is logged as a **deferred manual
> walkthrough**, the same class as this project's other screenshot/resize/screen-reader manual
> items. It is not a dropped task; it is a manual pass a human runs against a live dev server.

## The 49 routes to capture (from the production build's route tree)

Capture each at **1440px** width (desktop density is the default; `md:h-8` compaction is active at
this width). Auth-gated routes need a session for a role that can reach them — the demo-access
"View as [role]" flow (see `MEMORY.md`) is the fast way to reach every role's view.

The 49 real routes (the `/` root redirects and is not captured), from `find src/app -name page.tsx`:

`/login`, `/dashboard`, `/pos`, `/pos/sales`, `/pos/sales/[id]`, `/products`, `/products/new`,
`/products/[id]`, `/services`, `/services/new`, `/services/[id]`, `/suppliers`, `/suppliers/new`,
`/suppliers/[id]`, `/stock`, `/customers`, `/customers/new`, `/customers/[id]`,
`/customers/[id]/edit`, `/staff`, `/staff/new`, `/staff/[staffId]`, `/departments`,
`/departments/new`, `/departments/[id]`, `/roles`, `/branches`, `/branches/new`, `/branches/[id]`,
`/settings`, `/attendance`, `/audit-log`, `/leave`, `/leave/review`, `/payroll`, `/payroll/new`,
`/expenses`, `/expenses/new`, `/reports/sales`, `/reports/inventory`, `/reports/pnl`, `/messages`,
`/messages/[peerUid]`, `/seminars`, `/seminars/new`, `/seminars/[id]`, `/appointments`,
`/appointments/new`, `/intake-questionnaire`, `/lab-orders/pending`.

The clinical/lab/intake/seminar-attendance sections render inside `/customers/[id]`, so capture that
route in each of its expanded states too if Phase 46 wants them as separate frames.

## What "correctly themed" means at capture time (the Phase 45 baseline)

Every route above is **themed but structurally unchanged** — the correct palette, one shared
button/badge/card/input/table language, the sample's sidebar and header, `lucide-react` icons,
`FCFA`/XAF currency rendering, and a working offline build. It is **not** re-composed: no dashboard
grid, no POS split-pane, no bespoke detail-page layouts — those are Phase 46. The screenshots
capture the *themed baseline* so Phase 46 can measure its composition work against it.

See `../reference/README.md` for the binding visual spec these screens were themed against, and
`../phase-46-candidates.md` for the running log of page-level work deferred to Phase 46.
