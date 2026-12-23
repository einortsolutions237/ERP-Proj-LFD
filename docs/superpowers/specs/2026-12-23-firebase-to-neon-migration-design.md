# Firebase → Neon Database Migration — Design

## Context / Motivation

`erp-lfd` (the production Firestore project backing this ERP) is on the Firebase **Spark (free) plan** — contradicting this file's own history, which has stated "Blaze tier" as settled fact since the project's inception. As of 2026-12, the Spark plan's **"Free daily read operations per project (`(default)` database) per day"** System limit (50,000 reads/day) is being hit repeatedly — confirmed directly via Google Cloud Console → APIs & Services → Quotas, not just Firebase's simplified usage dashboard (which shows a *different*, less exhausted metric and had initially looked misleadingly healthy). Once the cap is hit, every Firestore read in the app fails with gRPC code 8 (`RESOURCE_EXHAUSTED`), surfacing to users as `/dashboard` and other pages hard-erroring. Confirmed recurrence pattern: the daily quota resets at midnight Pacific Time (08:00 UTC / 9:00 AM Cameroon/WAT in December) and is being re-exhausted within roughly 2 hours of each reset — meaning the outage is now a recurring, multiple-times-daily event, not a one-off.

The user has explicitly chosen to decline the immediate stopgap (upgrading `erp-lfd` to Blaze, which removes the hard daily cap) and instead commission a full migration off Firestore onto **Neon** (serverless Postgres), whose free tier is storage/compute-hour-based rather than a hard daily-operation-count cap. This document is the architectural design for that migration, produced via the `superpowers:brainstorming` process. **The business will continue to experience intermittent outages on the Spark plan for the duration of this migration's design and build** — this is a known, accepted tradeoff per the user's explicit choice, not an oversight of this plan.

## Goals

- Eliminate the hard daily-read-quota outage by moving the application's primary data store from Firestore to Neon (Postgres).
- Zero downtime during the migration — the business (POS, inventory, clinical records) cannot tolerate a scheduled outage window.
- Preserve every existing authorization/security guarantee (capability-based access control, audit logging, branch scoping) exactly as it works today.
- Preserve every existing transactional-integrity guarantee (atomic stock decrements, idempotent sale creation, atomic receipt-counter assignment, void's aggregated stock reversal) exactly as it works today.
- Keep the migration reversible at every step until the final per-collection Firestore-write removal.

## Non-goals

- **Not replacing Firebase Auth.** Nothing about the outage implicates Auth; replacing it would force every real staff member (13+ accounts) to reset their password and would require rebuilding the two-path strict/non-strict login security design (Phase 1's own login architecture) from scratch, for zero benefit tied to the actual problem. Firebase custom claims (`role`, `branchId`) remain the sole source of authorization truth, exactly as today.
- **Not a schema redesign exercise.** Where Firestore's document shape already matches how data is actually queried and used (e.g. immutable snapshot arrays), this migration preserves that shape as Postgres JSONB rather than forcing full relational normalization "because we can."
- **Not addressing the currently-known `npm audit` dependency vulnerabilities** (tracked separately, unrelated to this migration).
- **Not a stopgap for the current outage.** The Blaze upgrade was explicitly declined by the user as a parallel stopgap; this migration is the sole adopted remediation path, understood to take real engineering time.

## Architectural Decisions

### 1. Auth scope: keep Firebase Auth (Option A)

Firebase Auth (sessions, custom claims, the two-path strict/non-strict login) is **untouched** by this migration. Only Firestore's role as the application data store is replaced. Every existing `getSessionUser()` call, every custom-claims-based authorization check, and the entire login security design continue exactly as they are today, now reading staff/role data that happens to live in Neon instead of Firestore where a lookup is needed (e.g. the pre-flight strict-role-path lookup in `/api/auth/login`).

### 2. Cutover strategy: dual-write with incremental, per-collection cutover

Rejected: a big-bang cutover (freeze writes, one migration script, flip the app over). While simpler to reason about, it requires a maintenance window this live business cannot tolerate, and is all-or-nothing with a weak rollback story.

Adopted: **dual-write with incremental, per-collection cutover** — see "Dual-Write Mechanism" below for full detail. No scheduled downtime at any point.

### 3. Security-enforcement layer: no Postgres RLS, mirror today's server-only access model

Investigated and confirmed directly against this project's own history before deciding: Phase 43 (H-5) already deleted the client-side `getFirebaseDb()` export, so **no client-side Firestore read path exists today** — every read and write in this app goes through server-side Next.js API routes using the Firebase Admin SDK, which bypasses `firestore.rules` entirely. `firestore.rules` today functions as a defense-in-depth backstop against direct-to-Firestore access (e.g. a compromised client talking to the Firestore API directly), not as the thing actually enforcing authorization for real app traffic — that enforcement is 100% in application code (`hasEffectiveCapability`/`requireCapability`/`requireAnyCapability`).

Decision: **no Postgres Row-Level Security policies.** The same "only our server code ever touches the database" model carries over unchanged — Neon connection credentials are server-side-only environment variables, never exposed to any client, and the exact same capability-check functions gate every query exactly as they gate every Firestore read/write today. This preserves today's real security posture with zero new security-layer code to build, test, or maintain.

### 4. Schema design: hybrid relational + JSONB, not full normalization

Each Firestore collection maps to a Postgres table. Two categories:

- **Relational tables with real foreign keys** for entities that are genuinely relational and already queried that way: `customers`, `products`, `services`, `suppliers`, `branches`, `staff`, `departments`, `sales`, `treatmentPlans`, `treatmentPayments`, `stockMovements`, `productStock`, `treatments`, `appointments`, `labOrders`, `expenses`, `payrollRecords`, `pendingDeliveries`, `saleIdempotency`, `attachments`, `auditLogs`, `leaveRequests`, `conversations`/`messages`, `labResults`, `nursingVisits`, `patientDemographics`, `seminarAttendance`, `roleCapabilityOverrides`, `demoSessions`. Each carries a real `branch_id`/`customer_id`/`staff_id` foreign key instead of today's denormalized `branchId`-on-every-doc pattern — a genuine integrity improvement Firestore's document model couldn't offer.
- **JSONB columns** for immutable, write-once, never-relationally-queried arrays/snapshots: sale `line_items`, `payment_breakdown`; audit log `details`; treatment-payment snapshot fields are already scalar and need no special treatment; lab result value/unit/range/flag lines. Normalizing these into child tables would add schema and join complexity for zero real query benefit, since this data is never queried as "find all sales containing SKU X" — it's read back as a whole blob tied to one parent row, exactly as it behaves in Firestore today.
- **Sequential counters** (`salesReceiptNumber`, `treatmentPaymentReceiptNumber`) become a Postgres sequence (or a single-row counter table read with `SELECT ... FOR UPDATE`), a more natural fit than Firestore's transaction-read-then-set pattern.

The full column-by-column DDL for every table is implementation-plan-level detail, produced by `superpowers:writing-plans`, not this design doc.

### 5. Database client and query layer: Drizzle ORM over Neon's pooled connection

Two constraints drove this: (a) Vercel's serverless functions don't hold persistent DB connections well — Neon's pooled (PgBouncer-backed, transaction-mode) connection string is the standard, intended fix; (b) this app leans hard on real multi-statement transactions (CLAUDE.md: "any read-check-write sequence on a numeric quantity needs a real transaction") — stock decrements, the sale-creation transaction (idempotency + receipt counter + stock + backorder, atomically), void's aggregated per-product stock reversal, and treatment-payment receipt snapshotting all currently rely on genuine Firestore `runTransaction` semantics. Neon's lightweight HTTP-fetch driver does not support true interactive multi-statement transactions; a standard Postgres client against the pooled connection string does.

Decision: **`pg`-compatible client against Neon's pooled connection string, with Drizzle ORM as the query layer.** Drizzle was chosen over Prisma because it's a thin, SQL-shaped TypeScript layer with no generated engine binary and no client-proxy magic — consistent with this project's own stated aversions (no Proxy-based SDK init, no hidden abstraction) — and its `db.transaction(async tx => {...})` maps close to 1:1 onto every existing Firestore `runTransaction` block in this codebase, minimizing the conceptual rewrite needed in each route.

## Dual-Write Mechanism

- **Write path:** every existing write route (sale creation, void, stock movements/transfer, treatment payments, staff/customer edits, etc.) keeps its current Firestore transaction completely unchanged — **Firestore remains the source of truth for the entire duration of the migration.** Immediately after a Firestore write commits successfully, the same route performs the equivalent write to Neon inside a Drizzle transaction. A Neon write failure never fails the user-facing request and is never rolled back into Firestore — it's logged to a new `migration_sync_failures` table/queue for retry, the same "never block the user on migration plumbing" principle this project already applies to its own offline-queue design (Phase 18.1).
- **Backfill:** before dual-write is enabled for a given collection, a one-time script copies that collection's full history from Firestore into Neon — same dry-run-then-execute shape as the production wipe script already built and used in this project (`scripts/wipe-sales-treatment-data.js`).
- **Reconciliation:** after backfill and before any read cutover, a verification script compares Firestore vs. Neon counts/checksums for that collection.
- **Per-collection cutover order (lowest-risk first):**
  1. `branches`, `suppliers`, `products`, `services`, `settings`
  2. `customers`, `staff`, `departments`, `roleCapabilityOverrides`
  3. `expenses`, `payrollRecords`
  4. `treatments`, `treatmentPlans`, `treatmentPayments`, `appointments`, `labOrders`, `labResults`, `nursingVisits`, `patientDemographics`, `seminarAttendance`, `attachments`, `leaveRequests`, `conversations`/`messages`, `auditLogs`, `demoSessions`
  5. `sales`, `stockMovements`, `productStock`, `pendingDeliveries`, `saleIdempotency` — the heaviest-transaction group, migrated and verified last, with the longest confidence period before Firestore writes are dropped for this group.
- **Read cutover:** per collection, once backfill + dual-write + reconciliation are clean, **reads** for that collection flip from Firestore to Neon.
- **Write cutover:** only after reads have run clean on Neon for a confidence period (length TBD per collection risk, decided at implementation-plan time, not fixed here) does the route stop writing to Firestore for that collection.
- **Final state:** once every collection has fully cut over (reads and writes both on Neon, Firestore writes removed), all Firestore data-layer code is deleted from the app. Firebase Auth remains, untouched, throughout and after.

## Implementation Sequencing

Given the number of collections and the five-group cutover order above, this should be planned and executed as a **sequence of phase plans, one per cutover group** (matching this project's existing phase-based delivery convention), rather than one monolithic plan — each group's backfill, dual-write, reconciliation, read-cutover, and write-cutover is independently shippable and independently verifiable, and the last group (`sales`/`stockMovements`/`productStock`/`pendingDeliveries`/`saleIdempotency`) carries materially higher risk and review rigor than the first. `superpowers:writing-plans` should produce the first phase's plan (the schema foundation + Group 1 collections) rather than attempting to plan all five groups in one document.

## Decisions Deferred to Implementation Planning

These are deliberately left for the phase plans to specify with concrete values, not unresolved gaps in this design:

- Exact length of the confidence period required before dropping Firestore writes per collection group, likely longer for the final (`sales`/stock) group than the first.
- Concrete reconciliation-script tolerance (exact match required, or an acceptable small drift window during active dual-write).
- Whether `migration_sync_failures` entries get an automatic retry job or require manual replay.
- Full DDL (column types, indexes, constraints) per table.
- How the Neon pooled connection string and credentials are provisioned and stored (Vercel environment variables, matching today's Firebase Admin SDK credential handling discipline).
- Test strategy for the dual-write paths given this sandbox's known Firestore-emulator limitation (recorded repeatedly in this project's phase history) — likely needs a Neon branch/test database rather than an emulator equivalent.
