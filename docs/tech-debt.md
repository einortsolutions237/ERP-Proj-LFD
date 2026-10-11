# Technical Debt

Tracked deviations, deferred hardening, and known limitations accepted during a phase — each item names the phase it was deferred to.

## TD-1: Audit log before/after snapshots for update operations — RESOLVED (Phase 20, 2026-07-11)

**Deferred to:** Phase 2.1 or Phase 3 Hardening (not blocking Phase 2 completion — accepted as a known limitation, see `docs/superpowers/plans/2026-07-01-phase-2-uat-checklist.md`).

**Resolution:** `PATCH /api/products/[id]`, `PATCH /api/services/[id]`, and `PATCH /api/suppliers/[id]` now write `details: { before, after }` to their `product_edit`/`service_edit`/`supplier_edit` audit entries, capturing **only the fields actually part of the whitelisted edit** (each route already reads the existing doc for its partial-update merge, so the `before` snapshot was close to free — no new read was added). `POST /api/customers` now writes the full creation payload (`name`/`phone`/`email`/`address`/`notes`/`registeredBranchId`) to its `customer_create` `details`, reusing the exact object it persists so the log and the write can never drift. Backwards compatible: existing entries without `details.before`/`details.after` remain valid, and the audit-log viewer does not assume they exist. `_delete` actions were left as-is per the original scope (delete's "after" is just "gone"). Live-verified in Phase 20: a price-only product edit produced `{ before: { price: 500 }, after: { price: 525 } }` with the untouched `reorderThreshold` absent from both, and a customer create produced `details` matching its payload exactly. See `docs/superpowers/plans/2026-07-11-phase-20-tech-debt-resolution-completion.md`.

**Found during:** Phase 2 (Catalog & Inventory) live UAT prep, 2026-07-02.

**Current state:** `writeAuditLog()` (`src/lib/audit/log.ts`) records `action`, `actorUid`, `actorEmail`, `targetUid`, `branchId`, and an optional `details` object. For every Phase 2 create/edit/delete call site (suppliers, products, services), `details` is omitted entirely — the log proves *that* a record changed and *who* changed it, but not *what* changed. `stock_adjust`/`stock_transfer`/`permission_change` are the only actions that populate `details`, and even those carry the delta/reason, not a full before/after diff of the whole record.

**Proposed enhancement:** add an optional before/after snapshot to `details` for edit operations, where practical — e.g. `details: { before: {...changedFieldsOnly}, after: {...changedFieldsOnly} }`, capturing only the fields that were actually part of the whitelisted edit (not a full-document dump). Applies to `supplier_edit`, `product_edit`, `service_edit`, and any future edit actions.

**Constraints for the fix (per project decision):**
- Reuse the existing `writeAuditLog()` / `AuditLogEntry` framework — `details: Record<string, unknown> | null` already supports this without a schema change.
- Must be backwards compatible: existing entries without a before/after snapshot remain valid and readable; the audit log viewer (`/audit-log`) must not assume `details.before`/`details.after` exist.
- Scope to "where practical" — a route already has the pre-write doc read in hand for `PATCH` handlers (e.g. suppliers'/products' partial-update pattern already reads `existing` before merging), so the "before" snapshot is close to free; "after" is just the fields actually written. Don't add a new read solely to support this if a route doesn't already read the existing doc.
- Not required for `_create`/`_delete` actions — create has no "before", delete's "after" is just "gone"; only `_edit` actions are in scope for this enhancement.

## TD-2: Low-stock notification's "quantity before this movement" has a race window — RESOLVED (Phase 20, 2026-07-11)

**Deferred to:** Not scheduled — accepted as a known limitation for Phase 6 (not blocking Phase 6 completion; see `docs/superpowers/plans/2026-07-02-phase-6-notifications.md`).

**Resolution:** every `stockMovements` write from a sale/adjustment/transfer now snapshots the actual post-movement quantity as `resultingQuantity`, computed **inside the same transaction** that increments `productStock.quantity` (the transaction already reads the current quantity to guard against a negative result, so the resulting value is known there without a `FieldValue.increment` read-back). Touched exactly the three named write-path files — `api/sales/route.ts`, `api/stock/movements/route.ts`, `api/stock/transfer/route.ts` (the transfer writes both `resultingSourceQuantity` and `resultingDestQuantity` onto its two movement docs) — under the Opus-tier review rigor this note required. `functions/src/lowStock.ts`'s `onLowStock` now reads `resultingQuantity` directly off the movement doc instead of reconstructing "quantity before this movement" from a live `productStock` read, eliminating the race entirely; it falls back to the original reconstruction only when `resultingQuantity` is absent — i.e. for a `void` reversal (deliberately not touched; its always-positive delta can never trip the crossing check) or a pre-phase historical movement, both cases where the fallback is provably harmless. Live-verified in Phase 20 by forcing the race directly: two rapid same-product waste movements (M1 −6 crossing, M2 −1 not crossing) where live `productStock` was already polluted to 3 by M2 by the time the trigger read — M1's notification correctly reported its own `resultingQuantity` of "4 units", not the polluted "3 units" the old logic would have produced. See `docs/superpowers/plans/2026-07-11-phase-20-tech-debt-resolution-completion.md`.

**Found during:** Phase 6 (In-App Notifications) planning, 2026-07-02.

**Current state:** `functions/src/lowStock.ts`'s `onLowStock` trigger fires on every `stockMovements` create and must decide whether this specific movement newly crossed the product's `reorderThreshold`. It reconstructs "quantity before this movement" as `productStock.quantity (read live, after the trigger fires) - thisMovement.quantityDelta`. This is correct only if no *other* movement for the same product+branch lands between the original write's transaction committing and this handler's read. If a second movement does land in that window, the live `productStock.quantity` already reflects both movements, and the reconstructed "before" value is wrong — it could cause a missed notification (a real crossing not detected) or, less likely, a spurious one.

**Why not fixed now:** the only way to close this is for `stockMovements` itself to snapshot the resulting quantity at write time, but that means adding a field to the write path in `api/stock/movements/route.ts`/`api/stock/transfer/route.ts`/`api/sales/route.ts` — the exact already-audited files this phase was built specifically to avoid touching (see Phase 6's plan). Fixing TD-2 by touching those files is a legitimate future option, just not one available inside Phase 6's own constraints.

**Proposed enhancement (for whenever this gets prioritized):** add a `resultingQuantity` field to `StockMovement`, written inside the same transaction that already increments `productStock.quantity` (the value is already known there — `FieldValue.increment`'s result isn't readable in the same transaction, but the transaction can compute and set the exact resulting number directly instead of using `increment()`, or read-after-increment within the transaction). Then `onLowStock` reads `resultingQuantity` directly off the movement doc instead of reconstructing it, eliminating the race entirely.

**Constraints for the fix (per project decision):** whichever future phase does this must go through the same review rigor as any other change to `api/stock/movements/route.ts`/`api/stock/transfer/route.ts`/`api/sales/route.ts` (Opus-tier review for the transaction change, per this project's established practice for high-stakes Firestore transactions).

## TD-3: Customer deletion doesn't check for dependent clinical records — RESOLVED (Phase 15, 2026-07-05)

**Originally found during:** Phase 13 (Clinical Foundation), 2026-07-04; scope confirmed to also cover `appointments` during Phase 14 (Appointments), 2026-07-05; resolved comprehensively in Phase 15 (Laboratory), 2026-07-05; extended to a fifth collection in Phase 16 (Health Seminars & Protocol), 2026-07-06.

**Resolution:** `DELETE /api/customers/[id]` now checks `sales`, `treatments`, `appointments`, `labOrders`, and `seminarAttendance` independently (each a `where('customerId', '==', id).limit(1)` existence check mirroring the original `sales` pattern), rather than adding one more narrow check per collection as each new module landed. Live-verified in Phase 15: a customer referenced by only a lab order (no sales/treatments/appointments) is correctly blocked with a lab-order-specific message. Live-verified in Phase 16: a freshly-created customer referenced by only a seminar attendance record is correctly blocked with a seminar-attendance-specific message — proving the fifth check fires independently too, not just compiling alongside the others. No check against `labResults` is needed — a result always belongs to an order that already references the customer, so blocking on `labOrders` transitively covers it.

**Standing question, still open:** the fifth dependent collection Phase 15's report anticipated has now arrived (`seminarAttendance`, Phase 16), and — per Phase 16's own explicit scope boundary — this was resolved by adding the fifth check, not by revisiting the model. The question of whether this allowlist-of-dependent-collections shape remains the right long-term approach, or whether customer deletion should become a soft-delete/archive once *any* history exists (commercial or clinical), is **still genuinely open** and now more pressing with five collections in the allowlist. Worth deciding before a sixth dependent collection arrives, not after.

**Constraints for the fix (per project decision):** the soft-delete/archive question remains a real, separate decision — not to be folded into the next phase that happens to touch a dependent collection, the way Phase 16 was explicitly scoped to avoid it. Whichever phase finally makes this call should do so deliberately, not as a byproduct of adding a sixth check.

**Sixth collection arrived, Phase 18 (2026-07-06):** `pendingDeliveries` (introduced by Phase 18's backorder/pending-delivery model) is now the sixth independently-checked collection in this guard, added in the same phase that introduced it — matching the precedent Phase 16 set for `seminarAttendance`. This is the exact trigger point this note named as "worth deciding before a sixth dependent collection arrives" — the soft-delete/archive question itself remains genuinely unresolved and out of scope for Phase 18, per this note's own constraint that the decision be deliberate, not a byproduct of whichever phase happens to add the next check.

## TD-4: A deleted staff member's conversations become permanently unreachable, though the data survives

**Deferred to:** Not scheduled — accepted as a known limitation for Phase 19 (Messaging), per explicit user decision, 2026-07-07.

**Found during:** Phase 19 (Messaging) Task 2 review, 2026-07-07.

**Current state:** `GET /api/messaging/conversations` builds its list of reachable contacts by querying the `staff` collection directly (`candidates`) and only ever looks up a matching `conversations` doc *for* a candidate already in that list — it never surfaces a conversation whose peer no longer has a `staff` doc. Separately, `GET /api/messaging/messages?peerUid=X` (Task 3) resolves the peer via `getMessagingParty()`, which reads the peer's live Firebase Auth custom claims — and `DELETE /api/staff/[staffId]` deletes both the `staff` Firestore doc *and* the Firebase Auth account (`auth.deleteUser`). The combined effect: once a staff member with an active conversation is deleted through the existing, already-audited staff-deletion flow, that conversation disappears from the list *and* its thread becomes unreachable (`getMessagingParty` returns `null`, the thread route responds 404) for the surviving participant — even though the `conversations` doc and every `messages` doc are never deleted and still exist in Firestore. This is the same underlying shape as TD-3 (data outlives the routes that can reach it) but for staff deletion rather than customer deletion, and no dependent-collection guard exists on `DELETE /api/staff/[staffId]` today.

**Why not fixed now:** staff deletion is out of scope for a messaging phase — extending it to block on message history (mirroring TD-3's customer-deletion guard) is a product decision about whether staff deletion should ever be blocked by messaging history at all, not obviously the right call the way it is for clinical/commercial customer records. Surfacing orphaned conversations instead (using the conversation's own denormalized `participantNames`/`participantRoles` as a placeholder for the missing `staff` doc) is a real, scoped alternative fix but was deferred rather than folded into Task 2 on the spot, per this project's standing practice of not letting a phase turn into an unplanned bug hunt of adjacent routes.

**Proposed enhancement (for whenever this gets prioritized):** either (a) have `GET /api/messaging/conversations` also iterate `conversations` docs with no matching `staff` doc and emit them using the conversation's own denormalized `participantNames`/`participantRoles`, with `canReply: false` and a placeholder like "(former staff member)", and extend `GET /api/messaging/messages` to serve message history for such a peer using the same denormalized data instead of a live claims fetch when `getMessagingParty` returns `null` but a conversation doc exists; or (b) add a dependent-collection check to `DELETE /api/staff/[staffId]` mirroring TD-3's pattern, if a future product decision concludes staff deletion should be blocked by unresolved conversation history.

**Constraints for the fix (per project decision):** whichever approach is chosen, it should be a deliberate decision made by a phase that actually needs it, not a byproduct of unrelated work — same discipline TD-3's soft-delete/archive question is held to.

## TD-5: Deactivated (disabled, not deleted) staff remain fully messageable

**Deferred to:** Not scheduled — accepted as a known limitation for Phase 19 (Messaging), per explicit user decision, 2026-07-07.

**Found during:** Phase 19 (Messaging) final whole-branch review, 2026-07-07.

**Current state:** `PATCH /api/staff/[staffId]` deactivation sets `employment.status: 'inactive'` and calls `auth.updateUser(uid, { disabled: true })`, but leaves the `staff` Firestore doc and the account's Firebase Auth custom claims fully intact — only sign-in is blocked. Neither `GET /api/messaging/conversations` (candidate query has no `employment.status` filter) nor `getMessagingParty()` (`getAuth().getUser(uid)` succeeds and returns claims for a disabled account without error) treats a disabled account any differently from an active one. Net effect: a deactivated `branch_manager`/`it_admin`/etc. still appears as a reachable contact, `canMessage` still passes, and a message can still be sent to them — triggering a real `message_received` notification for an account that can no longer log in to ever read it. This is distinct from TD-4 above, which covers *deleted* staff (`getMessagingParty` returns `null`, thread 404s) — deactivation is a different, unhandled state.

**Why not fixed now:** low risk (a dead-letter notification, not a forbidden relationship opening) and, per project decision, this class of gap gets a tracked tech-debt entry rather than expanding a messaging phase into an unplanned audit of every staff-lifecycle interaction.

**Proposed enhancement (for whenever this gets prioritized):** exclude `employment.status === 'inactive'` staff from the candidate set in `GET /api/messaging/conversations`, and have `getMessagingParty()` also read the `staff` doc's `employment.status` and return `null` (or a distinct "recipient inactive" signal) when it's `'inactive'`, so `canMessage` correctly stops passing for a deactivated recipient the same way it already does for a deleted one.

**Constraints for the fix (per project decision):** should be resolved deliberately, same discipline as TD-3/TD-4 — not as a byproduct of unrelated staff-lifecycle work.

## TD-6: Design-rollout primitives (Button/Card/Badge/PageHeader/StatSummary/FormSection) not adopted across 7 modules — RESOLVED (Phase 40.6, 2026-08-04)

**Deferred to:** Not scheduled — flagged during Phase 38.6's final cross-initiative consistency audit, 2026-07-27.

**Found during:** Phase 38.6, Task 2 (final consistency audit).

**Current state:** Roles, Seminars (list + detail), the clinical-record sections of the customer detail page, Messaging, Accounting (Expenses/P&L), Payroll, and all four Reports pages (Sales/Inventory/P&L; Expenses has no separate report route) still render entirely with the pre-Phase-38.1 raw-Tailwind pattern — confirmed by grepping actual imports, zero uses of `Button`/`Card`/`Badge`/`PageHeader`/`StatSummary`/`FormSection` across any of them. The one partial exception is `Alert`, already present in several of these files via Phase 38.5's unrelated error-announcement sweep.

**Progress (Phase 40, 2026-08-02):** Roles and Seminars — the first two of the seven modules — are now migrated: `roles/page.tsx`, `RoleReassignmentTable.tsx`, and `RoleMatrix.tsx` (`PageHeader`/`Alert`/`Badge`), plus `seminars/page.tsx`, `seminars/new/page.tsx`, `SeminarForm.tsx`, `AttendanceForm.tsx`, and `SeminarDetailClient.tsx` (`PageHeader`/`Button`). `Card`, `FormSection`, and `StatSummary` weren't applicable in these two modules — no table wrapper in Roles/Seminars needed `Card` (matches the existing `StockTable`/`ProductTable` precedent of leaving table wrappers hand-rolled), and neither module had an existing form-field-pair grid or a stat count to migrate. Five modules remain: the clinical-record sections of the customer detail page, Messaging, Accounting, Payroll, and Reports — the latter also gets creative polish (new charts via `dataviz`), per `docs/superpowers/specs/2026-08-02-phase-40-series-ui-ux-refinement-design.md`'s Phase 40.1–40.6 roadmap. TD-6 stays open until Phase 40.6's whole-branch consistency audit confirms all seven.

**Progress (Phase 40.1, 2026-08-03):** The clinical-record sections of the customer detail page are now migrated — the third of the seven modules, and the first to use `Card` in this rollout (the phone/email/notes block on `customers/[id]/page.tsx`, confirmed byte-identical to `Card`'s default variant/padding). Scope covered the whole `customers/[id]/page.tsx` file (not just its literally-clinical sections, since a half-migrated page sharing one file would be worse than leaving it alone) plus eleven child/sibling components: `ClinicalSection.tsx`, `LabSection.tsx`, `IntakeSection.tsx`, `TreatmentForm.tsx`, `LabOrderForm.tsx`, `LabResultForm.tsx`, `AttachScanForm.tsx`, `DemographicsForm.tsx`, `NursingVisitForm.tsx`, `DeleteCustomerButton.tsx`, and `PendingDeliveriesSection.tsx`. Three deliberate exclusion categories were documented and held throughout: WCAG-driven dot-badges (appointment/lab-order/lab-flag status, where text stays `text-ink` rather than tone-colored for contrast reasons dating to Phase 15/19.2), the established colored-text-link pattern (Edit/Delete/View, already used identically in `StaffTable.tsx`), and `text-xs` bordered micro-buttons (no `Button` size variant fits a table cell or tight form grid). The customer-name `<h1>` header was deliberately left raw too — `PageHeader`'s `title` prop can't reproduce the existing truncate-plus-tooltip handling for a long, real, user-entered name. Four modules remain: Messaging, Accounting, Payroll, and Reports. Two components outside these seven module buckets should be named explicitly before Phase 40.6's consistency audit: `src/components/clinical/QuestionnaireEditor.tsx` (raw buttons/error, renders on `/intake-questionnaire`, correctly out of Phase 40.1's scope) and `src/components/customers/CustomerForm.tsx` (a sibling of the migrated `DeleteCustomerButton.tsx`, also still raw) — both belong to no TD-6 bucket and need explicit tracking so they don't pass through unmigrated and untracked.

**Progress (Phase 40.2, 2026-08-03):** Messaging is now migrated — the fourth of the seven modules: `messages/page.tsx` (raw `<h1>` → `PageHeader`) and `ThreadView.tsx` (Send `<button>` → `Button`, error `<p role="alert">` → `Alert`, message-list wrapper `<div>` → `Card`, preserving its `aria-live="polite"` attribute byte-for-byte — confirmed by a real `impeccable` audit pass, not just a plan-time read). `ConversationList.tsx` was reviewed and needed no primitive changes: its contact-row `<Link>` matches the established row-link convention (`StockTable`/`ProductTable`/`SalesTable`), its `<ul>` group wrapper shape-matches a table wrapper rather than `Card` (no zero-padding variant exists), its "no longer available" inline flag doesn't byte-match `Badge`'s error tone (no background/padding/rounding), `FormSection` doesn't apply (the compose bar is a single input+button row, not a field-pair grid), and `StatSummary` doesn't apply (no stat/count to summarize) — `ThreadView.tsx`'s own "← Messages" back link stays raw too, matching the established colored-text-link pattern. `ThreadView.tsx:107`'s thread-header `<h1>` (the peer's name plus a nested role `<span>`) was also deliberately left raw — a seventh exclusion — since `PageHeader`'s `title` prop is typed `string` and structurally cannot reproduce the name-plus-nested-role-span compound content, and its hardcoded `text-xl` would have changed this element's existing `text-lg`. Three modules remain: Accounting, Payroll, and Reports.

**Progress (Phase 40.3, 2026-08-03):** Accounting (Expenses) and Payroll are now migrated — the fifth and sixth of the seven modules: `expenses/page.tsx` and `payroll/page.tsx` (raw `<h1>` + link → `PageHeader` with `actions`), `expenses/new/page.tsx` and `payroll/new/page.tsx` (thin wrapper pages, raw `<h1>` → `PageHeader`), and `ExpenseForm.tsx`/`PayrollForm.tsx` (fields → `FormSection`, buttons → `Button`). An `impeccable` audit pass confirmed the new `id`/`htmlFor` pairs introduced across both forms (four in `ExpenseForm.tsx`, five in `PayrollForm.tsx`) are each unique within their own page and correctly associated with their input, and that `FormSection`'s grouping is a pure visual/grid wrapper — DOM order, and therefore tab order, is unchanged from each form's original top-to-bottom field sequence (Date/Category/Amount/Description; Staff/Start/End/Gross/Notes). `AttachReceiptForm.tsx` was reviewed and needed no primitive change — its "Attach receipt" control is a `text-xs` micro-button, the same exclusion category as Phase 40.1's per-row micro-buttons — confirmed by a clean `git diff` showing zero changes to the file. `reports/pnl/page.tsx` was deliberately excluded from this phase's Accounting scope: the series spec's Background section lists "Accounting (Expenses / P&L)" together, but its own Phase Breakdown table separates them — P&L's report page belongs to Phase 40.4's Reports scope, not 40.3 — resolving that looser wording as an intentional scope boundary rather than an oversight. One module remains: Reports (Sales/Inventory/P&L) — the seventh and final module.

**Progress (Phase 40.4, 2026-08-03):** Reports is now migrated — the seventh and final of TD-6's originally-named modules: `reports/sales/page.tsx`, `reports/inventory/page.tsx`, and `reports/pnl/page.tsx` (raw `<h1>` + inline filter form → `PageHeader` with a new `filters` prop, raw submit `<button>` → `Button`, and all 9 stat tiles — 5 in Sales, 1 in Inventory, 3 in P&L — from a hand-rolled `<div>` to `Card`). This is the first use of `PageHeader`'s `filters` prop anywhere in the app, used twice (Sales and P&L). An `impeccable` audit pass confirmed all 9 `Card` migrations individually kept `bg-surface` (the exact class Phase 40.1 dropped and had to hot-fix), the five new `id`/`htmlFor` pairs (`sales-report-start-date`, `sales-report-end-date`, `pnl-start-date`, `pnl-end-date`, `pnl-branch`) are each unique within their own page, the `filters` prop's wrapping `flex flex-wrap` div receives a single `<form>` child, so the wrap behavior doesn't get exercised — this matches the original raw form's identical non-wrapping shape, so it isn't a new regression, but it also means the row can't reflow at narrow viewports, and this hasn't been UAT-verified yet (Task 5 is still pending, and this project has a documented multi-phase history — Phases 24, 36, 38 — of its `resize_window` tool failing to actually change the viewport); worth a look during Task 5 or Phase 40.5 if it proves visually cramped, all eight deliberate exclusions (6 table wrappers, section `<h2>` sub-headers, Sales' sort-by links, empty-state text, `DownloadCsvButton`, Inventory's low-stock row tinting) are untouched, and `FormSection`/`Badge`/`StatSummary` were correctly not used — zero real issues found, no fix needed. Worth noting explicitly on the `DownloadCsvButton` exclusion: it wasn't touched because migrating it would mean editing a shared component (`src/components/reports/DownloadCsvButton.tsx`, also used on the Expenses page) beyond this phase's own three report-page files — a real scope boundary, not an oversight — but this phase's own "View" submit buttons are now proper `Button` primitives at a 44px touch target, which makes the omission more conspicuous than before: `DownloadCsvButton` still renders at roughly 30px (`py-1.5`), well under the Phase 38-established 44px touch-target reference. This delta is pre-existing, not introduced by this phase, and is a carry-forward item worth a look during Phase 40.5 or 40.6 rather than a new problem this phase created. `buildSalesReport`, `buildInventoryReport`, `buildPnLReport`, `isBranchLocked`, and all three `requireCapability` calls confirmed byte-unchanged (`git diff` of each migration commit shows only primitive swaps), and `tsc --noEmit` is clean. **The mechanical primitive rollout named in this entry is now complete across all seven of TD-6's originally-named modules** (Roles/Seminars, the clinical-record customer-detail sections, Messaging, Accounting, Payroll, and now Reports). **TD-6 itself remains open, not resolved by this phase** — per the series' own Phase 40.4/40.5/40.6 split, Phase 40.5 still adds Reports' creative polish (new charts via the `dataviz` skill) before Phase 40.6's whole-branch consistency audit is what formally marks TD-6 resolved. For the record: the series spec's own Background section (`docs/superpowers/specs/2026-08-02-phase-40-series-ui-ux-refinement-design.md`, lines 21-22) correctly names 3 Reports pages (Sales/Inventory/P&L, Expenses has no separate report route) and its Phase Breakdown table row for 40.4 (line 66) lists the same 3 pages by name but labels them "4 pages total" — a discrepancy in the spec's own table, resolved here as 3 pages actually migrated, matching the Background section and the actual routes in the repo, so it doesn't need re-discovering in Phase 40.5/40.6.

**Progress (Phase 40.5, 2026-08-03):** Reports' creative polish is now shipped — five new charts (`CategoryBarChart`/`RankedBarChart`) across Sales/Inventory/P&L, using only already-computed report data and two already-locked design tokens (`info`/`brass`), validated via `dataviz`'s `validate_palette.js`. Worth naming explicitly as a data point for future phases: the design originally specified `marine` for Sales/Inventory's four charts, matching the app's dominant-accent decision from the CECDE reconciliation (Phase 24) — the validator caught that `marine` fails the chroma floor as a *filled chart bar* specifically (0.07, below the 0.1 threshold), a use case distinct from the text/border/icon contexts `marine` was already validated for elsewhere in the app. `info` (`#2563eb`) replaced it after confirming the swap with the user mid-implementation. The lesson: a locked token being safe in its existing uses doesn't mean it's safe in a new one — each new use case needs its own validation pass, not an assumption of inherited safety. Task 5's `impeccable` audit-mode pass covered `CategoryBarChart.tsx`, `RankedBarChart.tsx`, and all three report pages, plus a real live-browser check (dev server already running, a minted session cookie for the `finance_admin` test account per the `verify` skill's pattern) — confirmed against real `erp-lfd` data that `RankedBarChart`'s `width={140}` Y-axis category labels wrap onto two lines rather than clip or overflow, even for the longest real names on record ("Phone Charging Cable", "Device Repair - Basic", "Re-Youth Beverage" all wrapped cleanly with no row overlap at the chart's 40px-per-category row height). The audit found and fixed two real heading-duplication issues, not the one originally flagged: P&L's chart heading and the table section below it both read "Expenses by category" (the item flagged going into this task), and — a second instance the live pass surfaced that the plan hadn't named — Sales' top-sellers chart and its table below both read "Top sellers" too, the identical inconsistency in a second place. Both chart headings (only the chart heading, not the table below) were renamed to name the cap explicitly: "Top 5 expense categories" and "Top 5 sellers". `bg-surface` was independently confirmed present on all five new `Card` wrappers by reading each of the three page files directly (the exact class Phase 40.1 dropped and had to hot-fix). Zero business-logic changes confirmed via `git diff --stat` against the pre-chart baseline: `src/lib/reports/` has no changes at all, and the three report pages show additions only (zero deletions) — `buildSalesReport`, `buildInventoryReport`, `buildPnLReport`, and all three `requireCapability` calls are byte-unchanged, and every existing table, the CSV export, and the sort-by links are untouched. **TD-6 itself remains open, not resolved by this phase** — per the series' own Phase 40.4/40.5/40.6 split, Phase 40.6's whole-branch consistency audit is what formally marks TD-6 resolved, not this phase's creative-polish work.

**Progress (Phase 40.6, 2026-08-04) — TD-6 formally resolved.** The whole-branch consistency audit (Task 3) read every file touched across Phases 40–40.5 together as one pass, rather than module-by-module, and found and fixed two real cross-phase drift instances — not the zero the task's own first draft initially claimed for one of them. First: `AttachReceiptForm.tsx`'s (Phase 40.3) micro-button/file-input had never been diffed byte-for-byte against the canonical `AttachScanForm.tsx`'s (Phase 40.1) identical-purpose control — it was missing the `min-h-11` touch target (rendering ~30px tall instead of 44px), used `px-2 py-1` instead of the canonical `px-3`, and its file input had no associated label at all, a real accessible-name gap for screen-reader users. Fixed with a mechanical copy of `AttachScanForm.tsx`'s class string and `sr-only`/`useId()`-based label pattern, content-only text changed. Second: `customers/[id]/page.tsx:171`'s Purchase History table wrapper had `bg-surface` and `shadow-[var(--shadow-card)]` transposed relative to the canonical order (confirmed against `StockTable.tsx:160` and the same file's own other, correctly-ordered table wrapper at line 226) — functionally inert since Tailwind class order doesn't affect generated CSS, but a genuine near-miss variant, caught by the task reviewer's own spot-check after the audit's first draft missed it. Both fixes are classified "(a) real drift, fixed" with zero color, logic, or component changes. Both Task 1 (`BarChartDatum` now a single shared declaration in `CategoryBarChart.tsx`, imported by `RankedBarChart.tsx` rather than redeclared) and Task 2 (`DownloadCsvButton.tsx` now renders `<Button variant="secondary">`, reaching the 44px touch-target reference) carry-forward fixes were confirmed still correctly in place. All four exclusion categories named across this rollout series — WCAG dot-badges, the colored-text-link pattern, `text-xs` bordered micro-buttons, and hand-rolled table wrappers — were re-diffed instance-to-instance across all seven modules and confirmed consistently applied (the two fixes above being the only exceptions found). `QuestionnaireEditor.tsx` and `CustomerForm.tsx` remain deliberately out of this rollout's seven-module scope, correctly still unmigrated and untouched. One judgment call was recorded but deliberately not fixed: the clinical forms (e.g. `DemographicsForm.tsx`) don't use `FormSection` field-pairing the way Accounting/Payroll's forms do, but which fields to pair has no canonical instance to copy from — it would be a new layout decision, not a mechanical class-string swap, so it's left as a recorded observation. Full detail: `docs/superpowers/plans/2026-08-04-phase-40.6-consistency-findings.md`; phase completion report: `docs/superpowers/plans/2026-08-04-phase-40.6-whole-branch-consistency-audit-completion.md`. Phase 38.5's screen-reader manual-verification gap, TD-7, and TD-8 remain open and are unaffected by this closure.

**Why not fixed now:** extending the six primitives across these seven modules is real and substantial (dozens of files) — genuinely its own scoped phase, not something to silently fold into a consistency-audit task.

**Proposed enhancement:** a dedicated design-rollout phase applying `Button`/`Card`/`Badge`/`PageHeader`/`StatSummary`/`FormSection` to these seven modules, following the same mechanical, zero-color/font-change discipline every prior design-rollout phase (10, 21, 22, 27, 28, 33, 34) has used.

**Constraints for the fix (per project decision):** should follow this project's established design-rollout playbook — a dedicated final review pass checking for drift *between* independently-styled screens, not just within each one (per Phase 10's own good practice).

## TD-7: A role with an active capability override does not automatically receive new capabilities added to its hardcoded default

**Deferred to:** Not scheduled — flagged during Phase 39's final whole-branch review, 2026-07-28.

**Found during:** Phase 39 (Dynamic Role Capability Editing), final whole-branch review.

**Current state:** `roleCapabilityOverrides` is complete-replacement, by design — the doc for a given role's capabilities is used exclusively when present, never merged with `ROLE_CAPABILITIES`'s hardcoded default for that role (see the Phase 39 section above). This means that once `super_admin` sets an override for a role, that role's effective capability set is pinned to exactly what was written at override time. If a later phase adds a new capability to that role's hardcoded default in `permissions.ts` (the normal way this project has always granted new roles access to new features), a role with an active override will *not* pick up that new capability automatically — it silently stays on the older, overridden set, with nothing in the UI (`RoleMatrix`, the override editor) surfacing that the role's effective capabilities have drifted from what a fresh read of `permissions.ts` alone would suggest.

**Why not fixed now:** this is an inherent property of complete-replacement semantics, which was itself a deliberate, reviewed design decision (a delta-merge model was considered and is a materially different, riskier design — order-of-application and conflict semantics between "hardcoded default plus override delta" are exactly the kind of ambiguity Option B's complete-replacement choice was meant to avoid). Detecting and surfacing staleness is a real, separate piece of UI/product work, not a one-line fix, and wasn't in Phase 39's scope.

**Proposed enhancement:** a UI warning on the override editor (`RoleMatrix`/the per-role override screen) when a role has an active override, and/or a "stale override" detector — e.g., comparing the override's `updatedAt` against a tracked last-changed timestamp for that role's hardcoded default, or diffing the override's capability set against the current hardcoded default to flag newly-added capabilities the override predates — so `super_admin` can make an informed decision about whether to update or clear the override after a phase changes that role's default.

**Constraints for the fix (per project decision):** must not change complete-replacement semantics itself — the fix is detection/surfacing only, not a switch to delta-merge. Should be scoped as its own deliberate phase once prioritized, not folded into whichever future phase happens to next add a capability to an overridden role's default.

## TD-8: Button's loading state hides accessible text, affecting screen-reader users — RESOLVED (Phase 41, 2026-08-05)

**Deferred to:** Not scheduled — flagged during Phase 40's final whole-branch review, 2026-08-02.

**Found during:** Phase 40 (Roles & Seminars Design-Primitive Rollout), final whole-branch review.

**Current state:** `Button.tsx:50` renders `{loading ? <LoadingSpinner /> : children}`, which replaces the button's label entirely with a spinner icon during submission. The spinner itself carries `aria-hidden="true"` (Button.tsx:22), so a screen reader announces the button as unnamed while a request is in flight. This is not only a screen-reader accessible-name gap — it is also a sighted-user information loss, since several of the affected submit buttons (e.g. this phase's "Saving…"/"Ordering…"/"Recording…") previously displayed distinct, action-specific in-flight text that the spinner now replaces entirely and uniformly. This affects seventeen call sites app-wide that pass the `loading` prop to `Button`: Login, StaffForm, StockAdjustForm, StockTransferForm, CheckoutForm, RoleCapabilityEditor (pre-existing, unchanged by Phase 40), SeminarForm.tsx and AttendanceForm.tsx (added by Phase 40, 2026-08-02), TreatmentForm.tsx, LabOrderForm.tsx, DemographicsForm.tsx, NursingVisitForm.tsx, and LabResultForm.tsx (added by Phase 40.1, 2026-08-03), ThreadView.tsx's Send button (added by Phase 40.2, 2026-08-03), and ExpenseForm.tsx and PayrollForm.tsx (added by Phase 40.3, 2026-08-03). Phase 40 did not introduce this defect — it's `Button.tsx`'s own pre-existing behavior — but each design-rollout phase that adopts `Button` for a submit action widens the affected-call-site count, from seven originally, to nine after Phase 40, to fourteen after Phase 40.1, to fifteen after Phase 40.2, to seventeen after Phase 40.3.

**Why not fixed now:** fixing `Button.tsx` itself is a cross-cutting change well outside any single design-rollout phase's scope (each a pure mechanical primitive-rollout phase); fixing only the newest call sites from whichever phase happens to touch `Button` next would create new inconsistency with the rest rather than resolve the underlying issue. This belongs as its own deliberate, scoped task.

**Proposed enhancement:** keep `children` visible alongside the spinner (e.g. spinner + text side-by-side) instead of replacing it entirely, or add an `sr-only` label / `aria-label` fallback when `loading` is true, applied once in `Button.tsx` so all seventeen existing call sites (and any future ones) benefit automatically. The first option (keeping children visible alongside the spinner) resolves both the screen-reader gap and the sighted-user information loss simultaneously, making it the preferred approach when action-specific in-flight messaging needs to remain visible.

**Constraints for the fix (per project decision):** should be its own deliberate, scoped phase/task — matches this project's own precedent for TD-4/TD-5/TD-6/TD-7 (documented, not folded into whichever phase happens to touch a call site next). Consistent with this project's already-accepted, documented screen-reader-verification gap (Phase 38.5/38.6) — live screen-reader behavior (not just correct `role`/`aria-live` attributes) cannot be verified in this environment, so a real screen-reader manual-check against the fixed version is part of the acceptance criteria.

**Resolution (Phase 41, 2026-08-05):** Fixed at the single shared component, per the original proposal's first option, adapted to this phase's explicit zero-sighted-visual-change constraint — the "keep text visible beside the spinner" idea was ruled out for that reason, not attempted and reverted. `Button.tsx`'s loading branch now renders `<LoadingSpinner /><span className="sr-only">{children}</span>` instead of `<LoadingSpinner />` alone, and the `<button>` gains `aria-busy={loading || undefined}`. `children` stays real DOM content, just visually hidden via the same `sr-only` utility already used elsewhere in this codebase (`AttendanceWidget.tsx`, `NursingVisitForm.tsx`'s loading skeletons, `NavShell.tsx`'s skip link) — sighted appearance is byte-identical to before (icon-only spinner). All 17 call sites listed above were checked individually going into this phase and confirmed to pass no custom loading label of their own — each relies purely on `children` as the label — so the single-component fix covers all 17 with no call-site changes and no deviations to flag. `tsc --noEmit` clean, full suite green (553/553, 24 files, no Button-specific tests existed to update). Live-verified against real `erp-lfd` data (three temporary staff accounts — `hr_admin`, `super_admin`, `cashier` — provisioned, exercised, and deleted afterward) by reading the actual rendered DOM during a real loading state (a temporary client-side `fetch` delay was used only to widen the window for inspection, never committed to source) across one call site per required category: Login (simple submit, no `disabled` combo), `StaffForm` (Staff module), `RoleCapabilityEditor` (Roles module — the resulting no-op `cashier` override was reset immediately after), and `CheckoutForm`'s quick-add button (POS module, and the one call site that also uses `disabled` for its own gating). All four showed `aria-busy="true"`, native `disabled`, the spinner (still correctly `aria-hidden`), and a real accessible name resolving to the button's original label via the `sr-only` span — confirmed via both direct DOM inspection and an accessibility-node query, not source-reading alone. This closes the DOM/accessibility-tree half of TD-8's own stated acceptance criteria; the other half — a live screen-reader manual check of actual announcement behavior — is the same pre-existing, accepted gap named in Phase 38.5/38.6 (real assistive-tech behavior, not just correct attributes, cannot be verified in this environment) and remains open, unaffected by this fix. Full detail: `docs/superpowers/plans/2026-08-05-phase-41-button-loading-accessibility-completion.md`.

## TD-9: Content-Security-Policy shipped report-only, not enforcing

**Deferred to:** Not scheduled — flagged during Phase 42 (Security Remediation), 2026-08-06, as a deliberate scope boundary of that phase's own M-2 fix.

**Found during:** Phase 42, Task 4 (security response headers).

**Current state:** `next.config.ts`'s `headers()` function sets a nine-directive Content-Security-Policy on every route (`source: '/:path*'`) via the `Content-Security-Policy-Report-Only` header, not the enforcing `Content-Security-Policy` header. A report-only CSP is observed by the browser and (if a `report-to`/`report-uri` endpoint were configured, which this phase did not add) can be logged, but it never actually blocks anything — every one of the six security headers this phase added is live and effective except this one, which today is documentation of intent, not a control.

**Why not fixed now:** flipping straight to enforcing without first seeing what a real deployment's real traffic reports as a violation risks silently breaking a legitimate script/style/connect source the plan's nine directives didn't anticipate — this project has been burned before by shipping a plausible-looking security/infra change blind (Phase 35's Vercel environment-variable debugging session, the mid-Phase-42 `firebase-admin` lockfile drift below). Flipping this one specific header needs to not repeat that pattern.

**Proposed enhancement:** run production with the current report-only header for a real deployment window (long enough to cover every role's normal usage pattern — POS, clinical module, reports, messaging), review whatever violations get reported, adjust the nine directives if a legitimate source was missed, and only then change `Content-Security-Policy-Report-Only` to `Content-Security-Policy` in `next.config.ts`. This needs an actual reporting endpoint or manual browser-console checking across representative sessions first, since this phase did not wire up a `report-to` collector — that's part of what "review the violations" requires before the switch is safe.

**Constraints for the fix (per project decision):** should not happen blind — the switch itself is a one-line config change, but the review that has to precede it is the actual work, and skipping that review is exactly the risk this entry exists to prevent. Should be its own deliberate, scoped task once a real deployment window's data exists to review, not folded into whichever future phase happens to touch `next.config.ts` next.

## TD-10: `firebase-admin`'s six moderate `npm audit` advisories are accepted, not fixed

**Deferred to:** Not scheduled — flagged during Phase 42 (Security Remediation), 2026-08-06, as H-3's documented, deliberately-not-attempted remainder.

**Found during:** Phase 42, Task 5 (dependency upgrades).

**Current state:** `firebase-admin` is pinned at `^14.1.0` in `package.json` (resolved to exactly `14.1.0` in `package-lock.json`, re-confirmed at Phase 42's own wrap-up). `npm audit --omit=dev` reports six moderate-severity advisories, all rooted in the same transitive chain — `uuid` (missing buffer bounds check) pulled in via `gaxios` → `teeny-request` → `@google-cloud/storage` → `firebase-admin`, plus `retry-request` on the same `teeny-request` branch. npm's own suggested fix is `firebase-admin@10.3.0` (`isSemVerMajor: true`, a genuine downgrade from the installed `14.1.0`) — the vulnerable range is `>=11.0.0`, and as of this phase, the latest published release (`14.2.0`, confirmed via `npm view firebase-admin version`) still carries the same vulnerable chain, so there is no available version — older or newer — that resolves this cleanly today.

**Why not fixed now:** a downgrade to `10.3.0` risks breaking this project's Firestore Enterprise named-database support (`getFirestore(app, 'default')`) and Cloud Functions v2 compatibility, both explicitly named as load-bearing in `src/lib/firebase/admin.ts`'s own comment — a major-version downgrade of the single most load-bearing dependency in this codebase, undertaken to fix a moderate (not high/critical) advisory chain, is a worse trade than living with the advisory. `npm audit fix --force` was deliberately never run.

**Proposed enhancement:** none available today — this is a wait-for-upstream item, not an engineering task. Periodically (or whenever the next dependency-adjacent phase runs) check `npm view firebase-admin versions` for a release newer than `14.2.0` whose own dependency tree has moved `@google-cloud/storage`/`gaxios`/`uuid`/`protobufjs`/`teeny-request`/`retry-request` out of the vulnerable ranges — re-run `npm audit --omit=dev` after upgrading to confirm the six advisories actually clear before considering this resolved, not just that the version number moved.

**Constraints for the fix (per project decision):** never resolve this via `npm audit fix --force` or an unreviewed downgrade — any fix here must be a genuine newer `firebase-admin` release, verified via a real `npm audit` re-run (not assumed from the changelog), plus a full `tsc`/`npm test`/`npm run build` pass before merging, given how load-bearing this dependency is (see the Phase 35 Firebase Admin SDK/`jose`/`jwks-rsa` debugging history this file already documents).

## TD-11: `middleware` file convention deprecated in Next.js 16.3, not yet migrated to `proxy`

**Deferred to:** Not scheduled — flagged during Phase 42 (Security Remediation), 2026-08-06, as an incidental finding of Task 5's dependency upgrade, unrelated to any of the five security findings that phase closed.

**Found during:** Phase 42, Task 5 (`next` 16.2.9 → 16.3.0 upgrade), surfaced by `npm run build`'s own compile-time warning output.

**Current state:** `npm run build` now prints `The "middleware" file convention is deprecated. Please use "proxy" instead. To migrate automatically, run: npx @next/codemod@canary middleware-to-proxy .` — this project's `middleware.ts` still uses the pre-16.3 convention. This is a warning only; the build succeeds and the middleware runs exactly as before. Not investigated further, not reproduced against a codemod run, no application behavior confirmed or assumed changed.

**Why not fixed now:** out of scope for Task 5, which was explicitly a dependency-only phase with no application code changes; discovered as a side effect of the version bump, not something that phase was scoped to act on.

**Proposed enhancement:** run `npx @next/codemod@canary middleware-to-proxy .` (or the equivalent manual rename) in a dedicated task, then re-run the full verification suite (`tsc`, `eslint`, `npm test`, `npm run build`) to confirm the migration is behavior-preserving before merging — `middleware.ts` gates authentication/session logic in this app, so this is not a mechanical rename to wave through without the same review rigor as any other change touching the auth path.

**Constraints for the fix (per project decision):** should happen before Next.js actually removes the `middleware` convention in a later major version, not urgently — today it's a warning, not a breaking failure. Whichever phase does this should treat it with the same Opus-tier review rigor this project already applies to auth-path changes, since `middleware.ts` is exactly that.

## TD-12: Staff/roles UI role pickers not narrowed to the actor's assignable set (C-1's UI layer)

**Deferred to:** Not scheduled — flagged during Phase 43's final whole-branch review, 2026-08-08, as a deliberate scope boundary of that phase's C-1 fix.

**Found during:** Phase 43 (Pre-Production Blockers), final whole-branch review.

**Current state:** Phase 43 closed C-1 (role-assignment privilege escalation) at the server layer — `POST /api/staff` and `PATCH /api/staff/[staffId]` now reject any role outside the actor's `ASSIGNABLE_ROLES[user.role]` set (a hardcoded role-identity map in `src/lib/auth/permissions.ts`). But the two UI role pickers were not narrowed to match: `src/components/staff/StaffForm.tsx` and `src/components/roles/RoleReassignmentTable.tsx` each still build their `<select>` options from `SELECTABLE_ROLE_OPTIONS = ROLES.filter(r => r !== 'super_admin')` — every non-super_admin role, viewer-agnostic. Consequence: an `hr_admin` creating staff still sees `doctor`/`general_manager`/`finance_admin` in the dropdown, fills the whole form, and only learns on submit (via a generic "You are not permitted to assign this role") that the pick was invalid. Server enforcement is correct and complete — this is a UX gap and an incomplete UI layer of this project's stated three-layer (UI/server/rules) model, not a security hole (an out-of-authority pick yields a clean 403). The *name-collision* half of the whole-branch finding (the local constant previously named `ASSIGNABLE_ROLES`, colliding with the new exported authority map) was fixed in-phase via the rename to `SELECTABLE_ROLE_OPTIONS`.

**Why not fixed now:** UI narrowing was out of Phase 43's server-side scope (C-1 + H-5), needs the acting viewer's role threaded into both components, and — as a UI change touching the create/edit-staff and roles surfaces — deserves its own review rather than being folded into a security-remediation phase's fix wave.

**Proposed enhancement:** filter each picker's options via `ASSIGNABLE_ROLES[viewerRole]` (adding a `viewerRole` prop where needed), so a viewer only ever sees roles they can actually assign — closing the UI layer of the three-layer model for role assignment, the same way `StaffForm.tsx`/`RoleReassignmentTable.tsx` already gate the super_admin-edit case by viewer identity.

**Constraints for the fix (per project decision):** must not weaken or duplicate the server-side `canAssignRole` check — the UI narrowing is a convenience/consistency layer on top of the authoritative server guard, never a replacement for it.

## TD-13: Legacy `clientIdempotencyKey` query fallback in the sale transaction is permanent until pre-cutover keys can no longer replay

**Deferred to:** Not scheduled — introduced during Phase 44 (Transaction Integrity), 2026-08-11, as the fix for M-1's legacy-key migration gap.

**Found during:** Phase 44, Task 2 (M-1) Opus review.

**Current state:** M-1 replaced the sale transaction's non-atomic idempotency check (`tx.get` on a `where('clientIdempotencyKey','==',key).limit(1)` query, which cannot lock a not-yet-existing document) with a `saleIdempotency/{sha256(key)}` companion doc read via a direct `DocumentReference` `tx.get` (which locks the key even when absent) plus `tx.create`. Because sales committed *before* this cutover carry a `clientIdempotencyKey` but have no companion doc, `POST /api/sales` falls back to the original query **on any companion-doc miss** so a post-deploy replay of a pre-cutover key (the offline queue's IndexedDB survives a deploy) returns the existing sale instead of duplicating it. This fallback does not reopen M-1 — a genuinely new key is locked by the companion `idemRef` `tx.get` first, so the query is never the sole check for a new key — but it does run on *every* keyed-sale miss (including new keys), i.e. it is a permanent extra single-field query (auto-indexed) inside the sale transaction, not just a legacy-only cost. The fallback also never back-fills a companion doc for a legacy key, so a legacy key pays the query on every future replay.

**Why not fixed now:** removing it prematurely would re-expose the duplicate-sale window for any pre-cutover key still resident in an offline device's IndexedDB queue.

**Proposed enhancement:** remove the fallback query from `api/sales/route.ts` once it is certain no offline-queue IndexedDB can still hold a pre-`saleIdempotency` key (e.g. after a defined retention window past deploy, or after confirming all devices have synced and cleared their queues). Optionally, a one-time backfill script writing `saleIdempotency/{sha256(key)}` for every existing `sales` doc with a non-null `clientIdempotencyKey` would let the fallback be removed immediately instead.

**Constraints for the fix (per project decision):** treat any change to `api/sales/route.ts`'s transaction with the same Opus-tier review rigor Phase 44 used; removing the fallback is a change to the idempotency guarantee and must be reasoned about, not waved through.

## TD-14: `saleIdempotency` accumulates one doc per keyed sale with no TTL

**Deferred to:** Not scheduled — flagged during Phase 44 (Transaction Integrity), 2026-08-11.

**Found during:** Phase 44, Task 2 (M-1) implementation + review.

**Current state:** the new `saleIdempotency` collection stores one small doc (`{ saleId, clientIdempotencyKey, createdAt }`) per keyed sale, written inside the sale transaction, and is never pruned — the same unbounded ledger-retention stance `stockMovements`/`sales` already take. At this business's transaction volume this is years of headroom, so it is not urgent.

**Why not fixed now:** a companion doc must outlive any possible replay of its key; a too-aggressive TTL would re-expose the duplicate-sale window TD-13 is also about. There is no volume pressure today.

**Proposed enhancement:** add a Firestore TTL policy on a `saleIdempotency` `expiresAt` field, set comfortably beyond the longest realistic offline-queue replay window, if collection size ever warrants. Natural to batch with any other retention/TTL work (e.g. the `rateLimits` TTL noted for M-9 in Phase 44.1's scope).

**Constraints for the fix (per project decision):** the TTL horizon must exceed the maximum time an offline device could hold an un-synced keyed sale, or it reintroduces the exact duplicate-sale risk M-1 closed.

## TD-15: Hardcoded cap-literal numbers in validation error messages can desync from `MAX_STRING`/`MAX_TEXT`

**Deferred to:** Not scheduled — flagged during Phase 44.1's (Input Validation Hardening) final whole-branch review, 2026-08-13.

**Found during:** Phase 44.1, Task 8 final review (Opus).

**Current state:** error messages across ~33 migrated route files spell out the cap as a literal string, e.g. `'name must be at most 500 characters'` — the "500"/"5000" text is not interpolated from `MAX_STRING`/`MAX_TEXT` (`src/lib/validation/index.ts`). If either constant is ever changed, the error text describing it would silently go stale, though the actual enforced cap (the real control) would still be correct — only the message text would be wrong.

**Why not fixed now:** ~101 occurrences across 33 files; interpolating them would reopen every file this phase already reviewed (including the Opus-tier `sales/route.ts`) purely to change message text, with zero runtime-behavior change — a large re-review surface for a cosmetic benefit. The desync risk is already partly mitigated: `tests/unit/validation.test.ts` asserts `MAX_STRING === 500` and `MAX_TEXT === 5000` literally, so any future change to either constant fails a test before it ships.

**Proposed enhancement:** when this is ever prioritized, either (a) interpolate the cap into every message (`` `at most ${MAX_STRING} characters` ``) in one mechanical sweep, or (b) add a single sweep-grep step to whatever future change modifies either constant: `grep -rn "at most 500 characters\|at most 5000 characters" src/`.

**Constraints for the fix (per project decision):** if the constants are ever changed without doing the sweep, that's the actual trigger condition to revisit this entry — not a scheduled date.

## TD-16: `PATCH /api/staff/[staffId]`'s editable-field passthrough has no length cap

**Deferred to:** Not scheduled — flagged during Phase 44.1's final whole-branch review, 2026-08-13.

**Found during:** Phase 44.1, Task 8 final review (Opus).

**Current state:** `src/app/api/staff/[staffId]/route.ts`'s `EDITABLE_FIELDS` loop (around line 69) copies `name`, `department`, `contact`, `emergencyContact`, `employment`, and `qualifications` from the request body into Firestore with no type check and no length cap at all — inconsistent with its sibling `POST /api/staff`, which this phase capped. Access is privileged (`admin.staff.edit`), so this is lower-urgency than an unauthenticated surface, but it's the largest uncapped surface remaining after Phase 44.1.

**Why not fixed now:** capping a passthrough loop over several differently-shaped fields (some nested objects, not flat strings) requires actually designing which sub-fields get which cap — a design decision, not a mechanical application of this phase's Migration Pattern, and therefore correctly out of Phase 44.1's own scope.

**Proposed enhancement:** a future phase should give this route the same per-field cap treatment the rest of Phase 44.1 gave every other route, deciding a cap tier for each nested field (name/department → `MAX_STRING`; qualifications, if free text, → `MAX_TEXT`; etc.).

**Constraints for the fix (per project decision):** should go through the same review rigor as any other staff-route change, given `PATCH /api/staff/[staffId]` is also where Phase 38.6/39/43's super_admin-protection and role-assignment guards live — a change here needs to be scoped narrowly to the validation gates, not touch those guards.

## TD-17: HeaderSearch regression fix was controller-verified under quota, not subagent-reviewed — RESOLVED (Phase 45 final review, 2026-08-14)

**Found during:** Phase 45, Task 8-fix (the HeaderSearch regression Task 9 surfaced).

**Resolution:** Phase 45's whole-branch final review (Opus) independently re-examined `src/components/layout/HeaderSearch.tsx` and confirmed both parts of the fix (commit `f78157a`) sound with no new breakage: the `useSyncExternalStore` no-op-subscribe idiom that replaced the `set-state-in-effect` eslint error (the post-mount `isMac` platform hint — the exact SSR-safe pattern Task 0 established for read-once charts), and the move of `preventDefault()` inside the `if (ENABLED)` guard so the browser's Ctrl+K isn't swallowed app-wide while search is disabled. The gap was always process (the original re-review subagent failed on an account-session quota, so the controller verified the ~3KB diff directly), not code; the independent review that was missing has now happened. Closed.

## TD-18: One Task 10 cosmetic density minor left unfixed

**Deferred to:** Not scheduled (Phase 46 form/density sweep) — flagged during Phase 45, 2026-08-14; item (1) removed as factually wrong at Phase 45 final review.

**Found during:** Phase 45, Task 10 (density touch sweep) review.

**Current state:** a small, non-functional inconsistency was left by the POS/clinical touch-density sweep: some `CheckoutForm.tsx` rows carry a redundant `min-h-11` alongside `size="touch"`. The redundancy is specifically that `min-h-11` is only redundant *when `size="touch"` is also present* (touch already guarantees the 44px floor at every breakpoint); `min-h-11` on its own does NOT hold at `md:` — Button's `md:min-h-0` wins there — so it must not be stripped from a button that lacks `size="touch"`. Harmless duplication, no effect on behavior, touch-target size, or the palette.

**Correction (Phase 45 final review):** a prior item (1) claimed `AttendanceWidget.tsx`'s Check In / Check Out buttons "dropped `text-sm`." That was factually wrong — `size="touch"` resolves to a class set that already includes `text-sm`, so no font size was ever lost. That item is removed, not deferred.

**Why not fixed now:** the remaining item is a cosmetic tidy-up with no correctness or accessibility impact; folding it into a bounded density-sweep task risks scope creep, and it belongs naturally with Phase 46's form/composition pass.

**Proposed enhancement:** during Phase 46's form sweep, drop the redundant `min-h-11` only where `size="touch"` already applies.

**Constraints for the fix (per project decision):** purely presentational — must not change touch-target sizing or button variants, and must not strip `min-h-11` from any button lacking `size="touch"`.

## TD-19: `TwoLineCell` and `EmptyState` primitives are exported but not yet adopted

**Deferred to:** Phase 46 (page composition) — flagged during Phase 45, 2026-08-14.

**Found during:** Phase 45, Tasks 5 and 6.

**Current state:** Phase 45 built two primitives that intentionally ship with zero consumers: `EmptyState` (Task 5, `src/components/ui/`) and the `TwoLineCell` helper on the `DataTable` primitive (Task 6). Both were deliberately *not* adopted during Phase 45 because adopting them changes a screen's **content** (the name+ID two-line cell treatment, and replacing ~20 hand-rolled empty states enumerated in `docs/design/phase-46-candidates.md`), whereas Phase 45's DataTable rollout was strictly chrome-only. They are ready to use, just unused.

**Why not fixed now:** adoption is content/composition work, which is exactly Phase 46's remit, not the theming layer's — pulling it into Phase 45 would have broken the chrome-only invariant the DataTable review verified byte-for-byte across all 18 tables.

**Proposed enhancement:** Phase 46 adopts `TwoLineCell` for the name+ID columns and `EmptyState` for the hand-rolled empty states listed in `phase-46-candidates.md`, per table/screen.

**Progress (Phase 47, 2026-09-13):** `TwoLineCell` adopted in two more tables, driven by a design-reference diff rather than this entry's own backlog note — `StockTable.tsx` (Product+SKU merged into one column) and `CustomerTable.tsx` (Name+Phone merged into one column), both desktop-only per this project's established mobile-card/desktop-table split, both with a `title` tooltip preserved on the primary label (a real gap the final whole-branch review caught: `TwoLineCell` shipped with no `title` prop, silently dropping the tooltip both tables previously had on their truncated identity cell — fixed in the same phase by adding an optional `title?: string` prop to `TwoLineCell` itself). **TD-19 remains open, not resolved** — Products (`ProductTable.tsx`) and Staff (`StaffTable.tsx`) name+ID/name+role columns, named in this entry's original scope, are still unaddressed, as is the ~20-spot `EmptyState` adoption from Phase 45 Task 5's list in `phase-46-candidates.md`.

**Constraints for the fix (per project decision):** each adoption is a content change and should be reviewed as such, not treated as a mechanical class-string swap.

## TD-20: `sanitizeFileName.ts` dropped its `eslint-disable no-control-regex`

**Deferred to:** Not scheduled — flagged during Phase 45 final review, 2026-08-14.

**Found during:** Phase 45, whole-branch final review.

**Current state:** `src/lib/**/sanitizeFileName.ts` uses a control-character-stripping regex but no longer carries the `// eslint-disable-next-line no-control-regex` comment it once had. This is currently harmless because the `no-control-regex` rule is not enabled in the project's ESLint config — but if that rule is ever turned on, the lint guard is gone and the file will error.

**Why not fixed now:** no active rule flags it today; re-adding a disable comment for a rule that isn't enabled is speculative and would itself trip `eslint-disable` unused-directive checks under some configs.

**Proposed enhancement:** if `no-control-regex` is ever enabled, re-add the scoped `// eslint-disable-next-line no-control-regex` directly above the regex.

## TD-21: Active-nav and hover backgrounds are visually identical (nav + DataTable head)

**Deferred to:** Phase 46 (page composition) — flagged during Phase 45 final review, 2026-08-14.

**Found during:** Phase 45, whole-branch final review.

**Current state:** two spots use the same token for two different states: the active nav item background (`bg-marine/10`) equals the inactive nav item's hover background, and the `DataTable` `headRow` background (`bg-slate/5`) equals a body row's hover background. This is a subtle visual ambiguity, not an accessibility failure — active nav state is conveyed to assistive tech via `aria-current`, and header rows are conveyed structurally via `<th>`/`scope`.

**Why not fixed now:** resolving it means choosing a distinct token for one of each pair, a visual-design decision better made in Phase 46's composition pass than mid-theming.

**Proposed enhancement:** during Phase 46, differentiate active vs. hover nav background and head vs. hover row background so the two states are visually distinguishable.

## TD-22: `formatCurrency` runs `Intl.NumberFormat` in SSR components (possible hydration text mismatch)

**Deferred to:** Not scheduled — flagged during Phase 45 final review, 2026-08-14.

**Found during:** Phase 45, whole-branch final review.

**Current state:** `formatCurrency` calls `Intl.NumberFormat` inside Server Components. `Intl` output can differ between the server's and the client's ICU data (notably a non-breaking space vs. regular space around the currency symbol), which can surface as a React hydration text mismatch on money values.

**Why not fixed now:** no mismatch has been observed in practice; confirming and fixing it needs a live manual walkthrough rather than a code change made blind.

**Proposed enhancement:** watch money-rendering screens during the manual walkthrough; if a mismatch appears, pin a fixed locale/formatting in `formatCurrency` or move formatting client-side.

## TD-23: `(dashboard)/layout.tsx` awaits `getBranchName` on every full page load

**Deferred to:** Not scheduled — flagged during Phase 45 final review, 2026-08-14.

**Found during:** Phase 45, whole-branch final review.

**Current state:** the dashboard layout awaits `getBranchName` on each full page load, adding one Firestore read app-wide per navigation that isn't a client transition.

**Why not fixed now:** the cost is a single small read, well within current performance budgets; optimizing preemptively isn't warranted.

**Proposed enhancement:** wrap the lookup in React `cache()` (or an equivalent per-request memo) if branch-name resolution ever shows up as a latency or cost concern.

## TD-24: 26 `<Button>` call sites still pin `rounded-lg` in className

**Deferred to:** Phase 46 (page composition) — flagged during Phase 45 final review, 2026-08-14.

**Found during:** Phase 45, whole-branch final review.

**Current state:** 26 `<Button>` usages still carry an explicit `rounded-lg` in their className. It is identical to the Button primitive's own token radius today, so there is zero visual difference — but it decouples those call sites from the token, so a future radius-token change would silently skip them.

**Why not fixed now:** removing them is a mechanical class-string cleanup that changes nothing visually today and is better batched with Phase 46's composition sweep than scattered through the theming layer.

**Proposed enhancement:** drop the redundant `rounded-lg` from Button call sites during Phase 46 so radius stays token-driven.

## TD-25: 48px header can overflow horizontally at ~320px

**Deferred to:** Not scheduled — flagged during Phase 45 final review, 2026-08-14.

**Found during:** Phase 45, whole-branch final review.

**Current state:** the 48px app header has no shrinkable child below the `sm` breakpoint, so at very narrow widths (~320px) its contents can overflow horizontally.

**Why not fixed now:** 320px is the extreme low end and no overflow was confirmed in the manual walkthrough; the fix needs a real narrow-viewport check to target correctly.

**Proposed enhancement:** give a header child a `min-w-0`/`truncate` or `flex-shrink` treatment so the header stays within the viewport at ~320px, verified on a real narrow device.

## TD-26: HeaderSearch disabled-input `title` is hover-only (no keyboard/SR affordance)

**Deferred to:** Not scheduled — flagged during Phase 45 final review, 2026-08-14.

**Found during:** Phase 45, whole-branch final review.

**Current state:** the disabled search `<input>` in `HeaderSearch` explains why it's disabled via a `title` attribute, which is only surfaced on mouse hover — keyboard-only and screen-reader users get no explanation.

**Why not fixed now:** search is a disabled placeholder feature; a fuller accessible explanation is better designed alongside enabling search than bolted onto the disabled stub.

**Proposed enhancement:** when search ships, convey the disabled reason via `aria-describedby`/visible helper text rather than a hover-only `title`.

## TD-27: CI gate runs eslint + tsc only, not `next build`

**Deferred to:** Not scheduled — flagged during Phase 45 final review, 2026-08-14.

**Found during:** Phase 45, whole-branch final review.

**Current state:** the CI quality gate runs `eslint` and `tsc --noEmit` but not a full `next build`. Build-only failures (the class Phase 30.1 hit, invisible to tests and typecheck) would not be caught by CI.

**Why not fixed now:** adding a build step lengthens CI and is an infra decision outside Phase 45's scope.

**Proposed enhancement:** add `next build` to the CI gate so build-only regressions are caught before merge.

## TD-28: `counters/salesReceiptNumber` is a global write hotspot with a real failure mode, not just contention

**Deferred to:** Not scheduled — flagged during Phase 48's final whole-branch review, 2026-09-15.

**Found during:** Phase 48 (Custom Receipt Redesign), final review.

**Current state:** every sale, in every branch, now reads and writes a single global `counters/salesReceiptNumber` document inside its own creation transaction, to assign a gapless sequential receipt number. Firestore's guidance of roughly one sustained write per second per document now applies across the whole app's sale volume, not per-branch/per-product as everywhere else in this codebase. This is not merely a slowdown: a sale transaction that repeatedly loses the contention race on this one document exhausts its retries and returns a 500, which the Phase 18.1 offline queue marks `needs_attention` — a failed sale, not just a slow one.

**Why not fixed now:** at this project's current volume (single digits to low tens of sales per day, one till per branch), contention on one document is effectively nil — the same "not a concern at current volumes" conclusion Phase 38.6 reached for the mobile-card/desktop-table doubling pattern. Fixing this preemptively (e.g. sharded counters, per-branch counters reconciled later) is real design work not justified by today's traffic.

**Proposed enhancement:** if sale volume grows enough that this becomes real (multiple branches transacting concurrently at meaningful frequency), consider a sharded-counter pattern (several sub-documents summed periodically) or revisit whether a strictly gapless global sequence is actually required versus an approximately-ordered one.

**Constraints for the fix (per project decision):** any change here touches `api/sales/route.ts`'s core transaction and needs the same Opus-tier review rigor as any other change to that file.

**Also applies to (added during Phase 51, Treatment Payment Receipts):** `counters/treatmentPaymentReceiptNumber`, a second, independent counter of the identical shape, written inside `POST /api/treatment-plans/[planId]/payments`'s transaction. Lower-volume than sales (installment payments, not every transaction), so even less of a concern today — same reasoning, not a new risk.

## TD-29: Receipt numbers are a single global sequence, not per-branch

**Deferred to:** Before a second branch goes live — flagged during Phase 48's final whole-branch review, 2026-09-15.

**Found during:** Phase 48 (Custom Receipt Redesign), final review.

**Current state:** `receiptNumber` (`api/sales/route.ts`) is assigned from one global counter shared across every branch. Correct and unambiguous for LFD Services' current single-location operation. Once a second branch is transacting, each branch's own printed receipts will show gaps in their local sequence (e.g. Branch A sees 1, 4, 7…) since numbers assigned to other branches' sales are invisible to it.

**Why not fixed now:** this project is architected for multi-branch growth but currently operates one location; per-branch numbering is a real product decision (does "gapless per branch" or "one global sequence across the company" matter more to the business?) that should be made deliberately, not as a side effect of whichever phase happens to add the second branch.

**Proposed enhancement:** if per-branch gapless numbering turns out to matter, switch to `counters/salesReceiptNumber_{branchId}` (one counter doc per branch) — a small, contained change to the same transaction code this phase already added.

**Also applies to (added during Phase 51, Treatment Payment Receipts):** `counters/treatmentPaymentReceiptNumber` is the same single-global-sequence shape. Unlike the sales counter, this one starts at 1 with no pre-existing physical paper booklet to reconcile against (confirm with Maxim before go-live if that assumption is wrong) — no counter-seeding action needed, unlike `counters/salesReceiptNumber`'s one-time 696 seed.

**Constraints for the fix (per project decision):** decide explicitly with the user before implementing either direction — this is a business-records question (what a printed receipt number means to the company), not a technical one.
