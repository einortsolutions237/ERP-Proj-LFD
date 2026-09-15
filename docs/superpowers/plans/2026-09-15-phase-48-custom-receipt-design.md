# Phase 48 — Custom Receipt Redesign

## Source

The user supplied two images: (1) the current system-generated receipt (a real
production sale, printed via the app's existing `window.print()` flow), and
(2) the company's actual paper "REÇU" form — a pre-printed booklet used
before/alongside this ERP — which they want every system-generated receipt to
match going forward, sized as A5 (half of A4).

## Current implementation (read in full before this plan was written)

- `src/app/(dashboard)/pos/sales/[id]/page.tsx` lines 193-248: a `hidden
  print:block` div, invisible on screen, the only thing that prints when
  `PrintReceiptButton.tsx` calls `window.print()`. Plain black-on-white,
  `max-w-sm`, English labels, shows Subtotal/Discount/Tax/Total.
- `src/lib/pos/getSaleDetail.ts`: assembles the `SaleDetail` the above page
  renders, from the `sales` doc plus joined branch/customer/staff names.
- `src/app/api/sales/route.ts`: the sale-creation transaction (this project's
  most heavily-reviewed file — every prior change to it has gone through
  Opus-tier review per `CLAUDE.md`'s established practice).
- No `@page` CSS rule exists anywhere in the app today — print sizing is
  whatever the browser/OS default is. No sequential receipt-number concept
  exists — sales are identified only by a Firestore auto-ID.
- `public/logo.png` already contains the exact circular LFD Services badge
  shown in the new design — no new asset needed.

## New design — element-by-element

- Circular logo (top-left) — reuse `public/logo.png`.
- Bold green tagline: "L'AMBASSADE DU BIEN-ETRE & L'ACCOMPLISSEMENT" (static
  company slogan, not sale data).
- "REÇU" + a red sequential number (e.g. "0000696").
- "NOM DU BÉNÉFICIAIRE …… Date ……" line — maps to `sale.customerName` (or a
  walk-in placeholder) and `sale.createdAt`.
- Table: Qté / Désignation / P.U / TOTAL — maps to
  `line.quantity` / `line.name` / `line.unitPrice` / `line.lineTotal`.
- A single "TOTAL" row (no Subtotal/Discount/Tax breakdown) — maps to
  `sale.total`.
- "Avance" / "Reste" boxes.
- "La Caisse" / "Le Client" signature-line labels (static).
- Footer: WhatsApp number, email, website, in green, with icons.
- Whole layout sized for A5 paper (the image is landscape-proportioned:
  1600×980 ≈ 1.63:1, closer to A5 landscape's 210:148 ≈ 1.42:1 than to A5
  portrait's 148:210 ≈ 0.70:1) — built as A5 **landscape**.
- Unlike the current receipt, this design is explicitly in color (green
  brand color, red receipt number) — the current print block's "deliberately
  no color tokens, receipts print on B/W printers" comment is being
  superseded by this explicit request, not silently overridden.

## Decisions made with the user before implementation (2026-09-15)

1. **Receipt number**: build a real, transaction-safe sequential counter
   (not a cosmetic derivation from the Firestore ID). A single global
   `counters/salesReceiptNumber` doc, incremented inside the exact same
   `db.runTransaction` that creates the sale in `api/sales/route.ts` — the
   same "any read-check-write sequence on a numeric quantity needs a real
   Firestore transaction" rule this project applies everywhere else
   (`CLAUDE.md`'s Never-repeat-these list). A replayed idempotent request
   (the `existing: true` early-return paths) does **not** consume a new
   number — it already has one from the original creation. A voided sale
   keeps its assigned number permanently; void never rolls the counter back.
   New sales start at 1 (no attempt made to guess or match the physical
   booklet's current count of 696 — the user can ask for the counter to be
   seeded to a specific starting value at any time, a one-line Admin SDK
   write, separate from this phase).
2. **Avance / Reste**: cosmetic only, no new business logic. `Avance` always
   displays `sale.total` (what was actually paid — every completed sale in
   this app is fully paid today; there is no partial-payment/layaway
   concept, which is a materially larger feature deliberately not built
   here). `Reste` always displays `0`. If partial payment becomes a real
   feature later, that is its own phase.
3. **Subtotal/Discount/Tax breakdown**: dropped from the printed receipt to
   match the new design exactly. The underlying `sale.subtotal` /
   `sale.discountAmount` / `sale.taxAmount` fields are untouched in the data
   model and still shown on the on-screen (non-printed) sale-detail view
   above the print block — only the *printed* block's line-item table
   changes to show just line items + one Total.

## Scope boundary

- `QueuedSaleReceipt.tsx` (the on-screen "sale queued, offline" confirmation
  card shown before a sale even reaches the server) is **not** a printable
  receipt and is out of scope — it has no `print:` styling and was never
  what gets printed.
- The on-screen (non-printed) sale-detail view above the print block
  (line-items table, payments table, pending-deliveries table) is
  **unchanged** — this phase only touches the `hidden print:block` section.
- `@page` sizing is added as a single, unscoped `@page { size: A5 landscape;
  … }` rule in `globals.css` (not a named/scoped CSS page) — the only
  print-relevant content in this app today is this one receipt block, so an
  app-wide A5 default carries no real-world downside now. If print support
  is ever added for another page (e.g. a report export), revisit this with
  a named `@page` rule scoped to just the receipt.

## Environment constraint carried into the implementation plan

This sandboxed environment's Firestore emulator (`npm test`'s
`firebase emulators:exec …`) does not reliably start (confirmed twice,
including a fresh check on the main checkout immediately before this plan
was written) — a pre-existing, environment-level limitation unrelated to
this change. Task 1 (the transaction change) still gets a real integration
test written, following this project's TDD practice, but it cannot be
executed in this session. `tsc --noEmit` and the existing unit suite
(`npx vitest run tests/unit`) remain runnable and are the gate for both
tasks; live/emulator verification of the transaction change is called out
as an explicit outstanding step for the user (or a future session with a
working emulator) to run before this reaches production — the same honest
handling this project used for Phase 47's identical constraint.

## Task list (see the companion implementation plan)

1. **(Opus-tier review — touches `api/sales/route.ts`'s core transaction)**
   Add a transaction-safe sequential `receiptNumber` to every new sale:
   `Sale`/`SaleDetail` types, `firestore.rules`, the transaction itself, and
   `getSaleDetail.ts`'s pass-through.
2. Redesign the printed receipt block in `pos/sales/[id]/page.tsx` to match
   the new design exactly, plus the `@page` A5-landscape CSS rule.
