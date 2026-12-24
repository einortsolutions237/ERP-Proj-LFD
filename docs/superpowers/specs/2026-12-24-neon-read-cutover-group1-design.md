# Neon Migration — Read Cutover for Group 1 Collections — Design

## Context / Motivation

Phase 1 of the Firebase→Neon migration (`docs/superpowers/specs/2026-12-23-firebase-to-neon-migration-design.md`) shipped schema, dual-write, backfill, and reconciliation for Group 1 (`branches`, `suppliers`, `products`, `services`, `settings`) — committed and pushed on `worktree-backdated-sale-date` / PR #1. Reconciliation against real `erp-lfd` data is clean (0 mismatches across all 5 collections).

Dual-write alone does not relieve the production outage this migration exists to fix: the Firestore Spark-tier daily **read** quota is what's being exhausted, and every page/route that reads these 5 collections still reads from Firestore today — dual-write only adds a Neon mirror on the write side. This phase closes that gap for Group 1: it switches the **read** path for these 5 collections from Firestore to Neon, which is the first piece of this migration that actually reduces Firestore read volume.

## Goals

- Every current read of `branches`, `suppliers`, `products`, `services`, `settings` used to serve a page or an API GET response comes from Neon instead of Firestore, with identical output shape (same fields, same `id` key) so no consumer-visible behavior changes.
- Replace the current pattern — the same `db.collection('<name>').get()` / `.doc(id).get()` call copy-pasted inline across ~50 files — with one shared, Neon-backed read module per collection (`src/lib/data/<collection>.ts`), so there is a single place that owns each collection's read logic going forward.
- Preserve dual-write exactly as shipped: every write still goes to Firestore first (source of truth, unchanged) and mirrors to Neon after, via the existing `mirrorToNeon` path.

## Non-goals

- **Not touching write-path logic.** No change to any route's write transaction, including reads that happen *inside* a write transaction for validation (e.g. `POST /api/products`'s SKU-uniqueness check and branch-existence check, both read inside the same Firestore transaction that creates the product). Those stay on Firestore — they're part of an already-audited transaction, and touching that code is out of scope and unnecessary risk for a read-cutover.
- **Not cutting over Groups 2-5** (customers/staff/departments, expenses/payroll, the clinical collections, or sales/stock). Each gets its own phase per the original design's sequencing.
- **Not adding a Firestore fallback on Neon read failure.** Decided explicitly (see below): a Neon read error fails the request the same way a Firestore read error would today. No dual-path read logic.
- **Not changing `firestore.rules`** — reads already go exclusively through the Admin SDK server-side; rules are an unused defense-in-depth backstop, untouched by this phase (per the original design's Decision #3).

## Scope: current read surface

Direct `db.collection('<name>')` reads for display/API purposes, by collection (API routes, Server Components, and lib helpers combined):

| Collection | Files reading it directly |
|---|---|
| `branches` | 27 |
| `products` | 14 |
| `suppliers` | 6 |
| `services` | 5 |
| `settings` | 3 |

(Some files appear in more than one row.) The exact file list and which specific function each call site needs is implementation-plan-level detail — the plan enumerates every call site as a task, this doc fixes the architecture they all move to.

## Decisions

### 1. One shared read module per collection, not a per-call-site swap

New files: `src/lib/data/branches.ts`, `suppliers.ts`, `products.ts`, `services.ts`, `settings.ts`. Each exposes plain async functions (`getBranches()`, `getBranch(id)`, `getActiveProducts()`, etc. — the plan enumerates exactly which functions are needed by grepping each call site's actual query shape, e.g. filters or ordering a given page currently applies client-side after `.get()`). Each function queries Neon via the existing `getDb()` singleton (`src/lib/db/neon.ts`) through Drizzle, and returns plain objects shaped identically to what the equivalent Firestore code returns today (same field names, `id` included).

Every one of the ~50 call sites is updated to call the shared function instead of querying Firestore inline. This touches the same number of files as a naive per-call-site swap would, but leaves one owner per collection's read logic instead of 10-27 copies, matching how this codebase already extracts shared lookups (`getBranchName.ts`, `getSaleDetail.ts`).

### 2. No Firestore fallback on Neon read failure

A Neon read error propagates and fails the request — same as a Firestore read error does today (an uncaught error in a Server Component hits Next.js's error boundary; an uncaught error in an API route returns 500). No new error-handling pattern, no dual-path logic. Rationale (discussed and agreed): a fallback would quietly re-couple every read to Firestore "just in case," undermining the reason for this migration, for a failure mode (transient Neon blip) that's rare and different in kind from the quota wall we're leaving. The real safety net is dual-write itself — Firestore stays current underneath, so a sustained Neon problem is fixed by rolling back the cutover for a collection, not by degrading per-request in production.

### 3. Timestamp representation: plain `Date`, not a Firestore-Timestamp shim

Neon/Drizzle returns `createdAt`/`updatedAt` as plain JS `Date`. Today's types (`Branch`, `Supplier`, etc.) declare these fields as `FirebaseFirestore.Timestamp`, and most consumers already convert immediately to a display string. **Correction from the builder check**: the same `data.X?.toDate?.().toISOString() ?? ''` pattern exists on **all five** collections' list/display pages, not just `branches/page.tsx` as this doc originally (incorrectly) claimed — the optional-chained `.toDate?.()` means every one of them would silently degrade to an **empty string** once the field is a plain `Date` with no `.toDate` method, rather than erroring loudly. Decision: new read functions return plain `Date` for these fields (the honest representation now that Firestore is leaving the read path), and **every one of the five list pages** is fixed to call `.toISOString()` directly. Each collection's plan task must include this fix and a test pinning it.

### 4. Mirror gaps found by the builder check — fixed as prerequisites, not deferred

The builder check found two real gaps in the dual-write mirror code (shipped in Phase 1) that would surface as visible, incorrect data once reads cut over to Neon:

- `DELETE /api/settings/[key]` has no `mirrorToNeon` call at all — a deleted setting would keep showing on the settings page after cutover.
- Branch and product `PATCH` mirrors are plain `UPDATE ... WHERE id` — if a row's original insert-mirror ever silently failed (logged to `migration_sync_failures`, never retried), every subsequent edit-mirror matches zero rows and reports success, permanently drifting that row.

**Decision:** both are in scope for this phase, as narrowly-scoped fixes to the mirror code itself — not the Firestore write transactions, which stay fully untouched per this doc's non-goals. Fix: add the missing settings-delete mirror call; convert the branch/product update mirrors to `INSERT ... ON CONFLICT (id) DO UPDATE` so a missed insert self-heals on the next edit. A full automatic-retry/replay job for `migration_sync_failures` is NOT in scope here — that's the original design doc's own already-deferred decision, unchanged; these two fixes just close the specific gaps that would otherwise be visible the moment Group 1 reads move to Neon.

### 5. Validation-read boundary, clarified

The builder check found a third category this doc's original Non-goals didn't clearly cover: reads that validate or gate a write but aren't inside a formal multi-statement Firestore transaction — e.g. the branch-existence checks in `api/staff`, `api/departments`, `api/seminars`, `lib/expenses/store.ts`; the SKU-collision check in `PATCH /api/products/[id]`; the supplier-still-referenced check in `DELETE /api/suppliers/[id]`; and the load-existing-doc reads inside PATCH/DELETE handlers generally.

**Decision:** the boundary is not "inside a formal transaction" but "gates or validates a write." Any read whose result decides whether a write is allowed or what it does — uniqueness checks, existence checks, referential checks, load-before-patch/delete — **stays on Firestore**, transaction or not. Rationale: dual-write's mirror fires after Firestore commits, not atomically with it, so a Neon-mirror lag window exists; a write-gating check needs the most current state to stay correct (an uniqueness check against a laggy mirror could admit a duplicate; an existence check could reject a just-created branch). Only reads that purely *display* already-committed data move to Neon.

### 6. Rollback mechanism: revert-and-redeploy, not a runtime switch

If a collection's cutover needs to be rolled back, the mechanism is reverting the commit(s) that switched its call sites to the Neon-backed read module and redeploying — not a runtime feature flag toggling between two read implementations. A flag would mean shipping and maintaining dual-path read logic, which this doc's Decision #2 already rejected for the steady state; keeping that rejection consistent for the rollback path too avoids building the thing we decided not to build, just gated behind a flag instead of an if-statement.

### 7. Testing approach for affected integration suites

The builder check found ~9 integration test files that seed fixture data into the Firestore emulator and call helpers (`getBranchName`, `getSaleDetail`, `buildPnlReport`, dashboard summaries, etc.) that will read Neon after this phase. Standing up a real Neon test branch with dual seeding is new infrastructure and credential surface for a phase whose whole point is reducing operational surface. **Decision:** mock the new `src/lib/data/*` functions directly in those suites (returning the same fixture shapes they currently seed into the emulator), consistent with how `dualWrite.test.ts` already mocks `getDb()` for the write side. The two unit tests that assert on the literal source string `getAdminFirestore().collection('branches')` (`productFormBranchQuantity.test.ts`, `staffFormBranchField.test.ts`) get updated to match the new implementation rather than deleted, since they're pinning real behavior, just via a stale assertion shape.

### 8. Verification approach

This is read-only — no data is mutated, so verification is lower-risk than the write-path work Phase 1 did. Per-collection, after cutover: `tsc`/`eslint`/unit tests, then a direct dev-server check against real `erp-lfd`/Neon data for every affected page (feasible here, unlike sale/stock transaction work, because nothing is being written).

## What's left to the builder

- The exact function signature(s) each collection's module needs, derived from each call site's actual query (plain `.get()` of a whole collection vs. a single-doc `.doc(id).get()` vs. any filtering/sorting currently done after fetch), and an explicit `ORDER BY id` to match Firestore's default ordering where a page relies on it.
- The full list of ~50 call sites, partitioned per Decision #5 into "moves to Neon" (display/GET reads) vs. "stays on Firestore" (write-gating reads), and the task breakdown across them (likely grouped by collection, matching Group 1's original 5-collection structure).
- Reverse mapper functions (Neon row → app type), parallel to the existing forward mappers in `src/lib/db/mappers.ts`. Postgres `numeric` columns convert back to JS `number`.
- Whether to tackle all 5 collections in one plan or split further — left to `superpowers:writing-plans` to size once the call-site enumeration is in hand.
- Cloud Functions under `functions/src` are out of scope — they stay on Firestore, since this doc scopes itself to Next.js pages and API routes.
