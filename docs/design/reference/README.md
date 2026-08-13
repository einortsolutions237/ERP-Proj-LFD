# Phase 45 visual reference — design sample distilled

Source sample: `lfd-erp-front-end-design` (github.com/maximfc/LFD-Front-End-Repo) — a 3-page
Vite + react-router prototype (Dashboard, Customers, POS), visual specification only. **Do not
port its `src/pages/` or `package.json` extras** (`@google/genai`, `express`, `dotenv`,
`framer-motion`/`motion` — all unused in its own `src/`).

> **Pixel screenshots deferred (environment limitation).** Driving a real browser / capturing
> viewport-accurate screenshots has no working path in this environment (the `resize_window` /
> browser-automation gap this project has hit repeatedly). Cloning + Vite-building the external
> sample to screenshot it adds network + toolchain risk for a *reference* artifact that every
> Phase 45 task already carries as a concrete spec in its own brief. This README captures that
> spec in text; producing `reference/*.png` at 1440px/1024px is logged as a **deferred manual
> walkthrough** (same class as this project's other screenshot/resize manual items). Task 11's
> `docs/design/current/` capture of the *re-themed ERP* is deferred on the same basis.

The concrete, contrast-verified values below are the binding reference for Tasks 2–11 (they also
live in each task's brief and the plan's "Go-ahead decisions" section).

## Palette (Tailwind v4 `@theme`, all pairings ≥4.5:1 WCAG AA)
| Token | Value | Notes |
|---|---|---|
| `marine` | `#047857` | primary accent; `bg-marine text-white` = 5.48:1 |
| `brass` | `#7C3AED` | secondary accent (violet) |
| `ink` | `#061732` | text |
| `paper` | `#F9FAFB` | app background |
| `surface` | `#FFFFFF` | cards/header |
| `mist` | `#E5E7EB` | borders |
| `slate` | `#475569` | muted text; `bg-slate/5` = table header/hover fill |
| `success` | `#166534` | forest — **kept distinct from marine** (no CTA/arrow collision) |
| `warning` | `#A35207` | text-safe amber; bright amber only as `bg-warning-light text-ink` fill |
| `danger` | `#C62B2B` | |
| `info` | `#1D4ED8` | |
| `-light` family | tinted bg + darkened fg | adopt; e.g. `#166534` on `#dcfce7`=6.49, `#C62B2B` on `#fee2e2`=4.55 |

## Radii & shadow
- `--radius-card: 0.75rem` (`rounded-xl` cards), plus `--radius-control`, `--radius-badge`.
- Card shadow: `0 1px 4px -1px rgb(6 23 50 / 0.05)` (subtle). `--shadow-card-hover`, `--shadow-popover` retained.
- `scrollbar-hide` utility ported from the sample.

## Typography
- Target stack: **Inter** (display/body) + **JetBrains Mono** (mono/`tabular-nums`) — self-hosted via `next/font/local` (Task 11), replacing `next/font/google`.

## Table chrome (`DataTable` primitive, from the sample's Customers table)
- Header: `bg-slate/5` with `border-y border-mist`.
- Body: `divide-y divide-mist`, rows `hover:bg-slate/5`.
- Cells: `px-4 py-2`. Actions column right-aligned.
- Two-line cell helper: primary label + `font-mono` sub-label (name+ID treatment) at **`text-xs`** (12px floor — `text-[10px]` rejected).

## Sidebar
- Collapsible: 220px ↔ 64px, state persisted in a **cookie** (SSR-safe, no flash).
- Active item: left rail `w-1 h-5 bg-marine rounded-r-full`, `bg-marine/10 text-marine`.
- Group headings: `text-xs` uppercase `tracking-widest`.
- `lucide-react` icons replace the ~30 hand-rolled SVGs.
- **5 groups:** OVERVIEW / CARE / OPERATIONS / COMMERCE / ADMINISTRATION (see plan grouping table).
- **Capability gating preserved verbatim** — every link filtered through `hasEffectiveCapability`, `Capability | Capability[]` union handled, empty groups hidden.

## Header (`NavShell`)
- 48px, `border-b border-mist bg-surface sticky top-0`.
- `HeaderSearch` (⌘K / Ctrl+K) over **existing** API routes only — disabled-with-tooltip if none.
- `BranchSwitcher`: static label for branch-locked roles (`isBranchLocked`), no branch-switching API.
- Logo self-hosted in `public/` (sample's remote logo URL is an unrelated Firebase project, CSP-blocked).
- `QueueStatusIndicator` retained with its existing role check.

## Density split
- Mouse-driven/info-dense (reports, staff, settings, audit log, suppliers, departments, branches): `min-h-11 md:h-8`.
- Touch-first (POS, clinical intake, lab results, attendance): `min-h-11` at every breakpoint.
- `text-xs` (12px) is the floor everywhere. `size="touch"` Button variant opts out of the desktop shrink.

## Currency
- `formatCurrency` via `Intl.NumberFormat('fr-CM', { style: 'currency', currency: 'XAF', maximumFractionDigits: 0 })` — no decimal point on money (closes L-1).
