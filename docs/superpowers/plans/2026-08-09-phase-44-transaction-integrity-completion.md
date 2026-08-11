# Phase 44 — Transaction Integrity (H-3, M-1, M-10) — Completion Report

**Date:** 2026-08-11
**Plan:** `docs/superpowers/plans/2026-08-09-phase-44-transaction-integrity.md`
**Executed via:** Subagent-Driven Development on `main`, **Opus-tier review on every task and the whole-branch review** (transaction-path phase, per TD-2's precedent). Ledger: `.superpowers/sdd/2026-08-09-phase-44-transaction-integrity/progress.md` (git-ignored).
**Commits:** `c655085..7555e54` — `ef871af`+`4368f7a` (Task 1 M-10 + test tighten), `673f3e1`+`cafdf00` (Task 2 M-1 + legacy fallback), `1c7309e` (Task 3 H-3b), `b4878ba`+`2911697` (Task 4 H-3a + aggregation fix), `7555e54` (whole-branch fix wave).

## Context: the second sub-phase of the renumbered integrity/hardening tier

Phase 44 is the transaction-critical trio of the register's integrity/hardening tier (the user's original "Phase 43"). Structure decided at go-ahead: **Phase 44 = H-3 + M-1 + M-10** (the three findings that touch the sale/void/fulfil/stock transactions and all need Opus review), **Phase 44.1 = the rest** (M-3/M-4/M-5/M-6/M-7/M-8/M-9, H-6, M-11/M-12). The register's **H-4** (security headers) was already closed by Phase 42 and correctly excluded.

## What shipped

| Finding | What | Key commits |
|---|---|---|
| M-10 | Stock transfer & movements transactions validate `products/{id}` + `branches/{id}` existence (reject 400 on phantom FKs) | `ef871af`, `4368f7a` |
| M-1 | POS idempotency made atomic — `saleIdempotency/{sha256(key)}` companion doc read by direct ref (locks the key) + `tx.create`, with a legacy `clientIdempotencyKey`-query fallback | `673f3e1`, `cafdf00` |
| H-3b | Pending-delivery fulfilment decrements stock by `quantityOwed`, writes a `delivery_fulfillment` movement (with `resultingQuantity`), rejects fulfilling a voided sale, and (fix wave) rejects fulfilment that would drive stock negative | `1c7309e`, `7555e54` |
| H-3a | Void cancels still-pending deliveries AND reverses both `sale` and `delivery_fulfillment` decrement movements, aggregated per `productStock` doc | `b4878ba`, `2911697` |

**Design decisions carried from go-ahead:** (1) void reverses `delivery_fulfillment` movements too — closing the fulfil-then-void stock-loss gap, a deliberate extension of the documented "reverse `type:'sale'`" semantics; (2) new `stockMovements.type = 'delivery_fulfillment'`; (3) new `pendingDeliveries.status = 'cancelled'`. New collection `saleIdempotency` (rules-closed).

## The two findings the review process caught that the plan missed

This phase is a clean demonstration of why the transaction tier gets Opus task reviews **and** a whole-branch review:

1. **M-1 legacy-key migration gap (Task 2 Opus review, Important).** The plan's companion-doc check consulted *only* `saleIdempotency`, so existing production sales — which carry `clientIdempotencyKey` but have no companion doc — would be invisible to the new check; a post-deploy replay of a pre-cutover key from the offline queue's IndexedDB would create a duplicate sale, the exact bug M-1 prevents. Fixed with a legacy query fallback consulted only on a companion-doc miss (safe: a legacy key's sale already exists, so the query's lock-limitation is irrelevant; new keys are still locked by the companion ref first, so M-1 stays closed).

2. **Fulfilment negative-stock guard (whole-branch review, Critical).** The plan deliberately chose *not* to guard fulfilment against negative stock, and the Task 3 Opus review agreed — both judging fulfilment in isolation. The whole-branch review, tracing across routes, found that a partial restock (< `quantityOwed`) + a Fulfil click drives `productStock` negative, which then breaks the `Math.min(currentQuantity, pl.quantity)` invariant in `api/sales/route.ts` — the next sale becomes a stock *increase* with an inflated backorder and a positive-delta `'sale'` movement. A genuine double-count in a transaction-integrity phase. Fixed with the same `resultingQuantity < 0 → 409` guard the two sibling decrement paths already have (full-quantity-only fulfilment is the Phase 18 design, so rejection is correct).

A third, subtler correctness fix landed in Task 4's own review: two `FieldValue.increment` writes to the **same** `productStock` doc in one transaction do **not** compose (the later replaces the earlier for that field), so a same-product fulfil-then-void would have restored only one of the two decrements. Fixed by aggregating restore deltas per `productStock` doc into a Map and issuing one increment per unique doc.

## Verification

- `npx tsc --noEmit` — clean.
- `npx eslint .` — 38 problems (34 errors, 4 warnings), byte-identical to the Phase 43 baseline; **zero introduced by Phase 44** (all Phase 44 files lint clean).
- `npm test` — **620/620 pass** (37 files), up from 596 at Phase 43: +24 Phase 44 tests (M-10 FK 7, M-1 idempotency incl. concurrency + legacy-fallback, H-3b fulfilment incl. over-fulfilment 409, H-3a void incl. multi-product aggregation).
- Reads-before-writes verified line-by-line in all five modified transactions by the whole-branch review.
- NOT `npm run build` (L-3 Google-Fonts-at-build-time, out of scope).

## Outstanding actions (not code — deliberately not done here)

1. **Live verification** (controller + user, real `erp-lfd`, clean up after): the full lifecycle in both orderings — sale→backorder→fulfil→void (stock nets to full restore) and void-then-fulfil (fulfil rejected by the `voidedAt` re-check) — plus the new **over-fulfilment 409** (replenish below owed → fulfil rejected), M-10 phantom-branch 400, and M-1 replay 200.
2. **Pre-Phase-44 stuck-delivery backfill.** Void didn't cancel deliveries before this branch, so any existing `pending` delivery under an already-voided sale in `erp-lfd` now shows on the dashboard/customer page with a Fulfil button that will always 409. Safe, but unclearable through the UI. Recommend a one-time deploy-time backfill (`status: 'cancelled'` where the parent sale has `voidedAt != null`), or confirm the count is zero-or-tiny in production. (Same shape as Phase 43's rules-deploy: a deploy-adjacent data action, not a code change.)
3. **Tag `phase-44-baseline`** (tag-on-request-only), after live verification.

## Accepted residuals / notes (on record, no action)

- **Every keyed sale pays the legacy fallback query, not just legacy keys** — the fallback runs on any companion-doc miss, which includes genuinely-new keys. Cost is one auto-indexed single-field query inside an already-multi-read transaction. Acceptable; tracked as **TD-13** with a removal trigger.
- **Multi-branch void aggregation is structurally unreachable** for a single sale (every movement inherits `user.branchId`), so only the multi-*product* path needed a test — added in the fix wave.
- **Cancelled deliveries record no `cancelledAt`/`cancelledBy`, and the `sale_void` audit doesn't name cancelled deliveries.** Reconstructable from the sale's `voidedBy`/`voidedAt` + the delivery's `saleId`. Thinner trail (TD-1 class), deliberately not expanded in a security phase.
- **A replay whose original sale was since voided returns 200 with that voided sale's id/total** — presents to the offline queue as a clean success. Pre-existing response shape, now authoritative via the companion doc. Named here, not changed.
- `saleIdempotency` has no TTL (one small doc per keyed sale, unbounded) — ledger-retention tradeoff, tracked as **TD-14**.

## New tech debt

- **TD-13** — remove the legacy `clientIdempotencyKey` query fallback in `api/sales/route.ts` once no offline-queue IndexedDB can still hold a pre-cutover (pre-`saleIdempotency`) key.
- **TD-14** — `saleIdempotency` accumulates one doc per keyed sale with no TTL; add a Firestore TTL policy if volume ever warrants (consistent with, and can be batched into, TD-9/M-9-style retention work).
