# Phase 44a — Attachment Upload Hardening (H-2 upload + M-5 ingress) — Completion

**Date:** 2026-08-12
**Scope:** the two "half-fixes" from the external audit register that were left open inside already-shipped phases — the upload-side branch guard (H-2) and filename ingress sanitisation (M-5). One file + one new test suite. Executed directly on `main` (single-file security fix; no implementer subagents), test-first, gates green.

## Findings closed

### H-2 (upload) — cross-branch attachment write
`POST /api/attachments` read the related document's `branchId` (denormalising it onto the attachment) but **never compared it to the actor's branch** — `isBranchLocked` wasn't even imported. The download route (`GET /api/attachments/[id]`) had the guard since Phase 42; the upload side never did. A branch-locked holder of the relevant `manage` capability could attach a file to another branch's expense or lab record. (Reachability today is narrow — no branch-locked role holds an attachment `manage` capability by default — but a Phase 39 capability override could grant it, and the whole point of the H-1 branch-scoping work is that these checks must not depend on current role assignments.)

**Fix:** after the existence check + `branchId` read, added:
```ts
if (isBranchLocked(user.role) && branchId !== null && branchId !== user.branchId) {
  return NextResponse.json({ error: 'relatedDocId does not reference an existing document' }, { status: 400 })
}
```
- `branchId === null` (org-wide records like `labResults`) stays attachable by any holder of the manage capability — mirrors the download route's null handling.
- Returns the **same 400 + message as a non-existent related doc**, not a distinct 403, so a branch-locked user can't enumerate other branches' documents by the response — the write-side equivalent of the download route's deliberate 404-not-403 choice.

### M-5 (ingress) — raw filename in storage path + unbounded length
`sanitizeFileName` was applied only on egress (the download `Content-Disposition` header). The upload route built `storagePath` from raw `file.name` (line 69) and stored `fileName` raw (line 82) — a filename containing `/` reshaped the bucket, and there was no length cap. `sanitizeFileName`'s own comment already documented the intended design: "the actual storage path is always the server-generated `attachmentRef.id`, never this value."

**Fix:**
- `storagePath` is now fully server-generated: `attachments/${relatedCollection}/${relatedDocId}/${attachmentRef.id}` — zero client input in the path.
- Stored `fileName` and the audit-log `details.fileName` now use `sanitizeFileName(file.name) || 'file'` (strips control chars / quotes / path separators, caps at 255, falls back if nothing legible remains).
- **Backward compatible:** the download route reads the stored `storagePath` verbatim and re-sanitises `fileName` idempotently, so pre-existing attachments (raw filename in path) still download correctly.

## Tests (`tests/integration/attachmentUploadHardening.test.ts`, +5)
Test-first: all three vulnerability checks **failed against the unmodified route** (cross-branch upload returned 201 not 400; `storagePath` contained `-a/b/../evil.pdf`; `fileName` was 304 chars), then passed after the fix. Uses the same Phase-39-override technique as `attachmentBranchScoping.test.ts` to grant `branch_manager` the `manage` capabilities so the guard can be exercised against a real branch-locked role.
1. Branch-locked user → other-branch record → 400 (same message), nothing written.
2. Branch-locked user → own-branch record → 201 (positive control).
3. Branch-locked user → null-branch record (`labResults`) → 201.
4. Filename with `/` → `storagePath` has no filename; `fileName` sanitised.
5. Over-255 filename → capped.

## Verification
- `npx tsc --noEmit` — clean.
- `npx eslint .` — 38 problems (34 errors, 4 warnings), **byte-identical to the phase-43/44 baseline** (pre-existing M-7 debt); zero new. Changed files lint clean.
- `npm test` — **625/625** (38 files), +5 over Phase 44's 620; existing `attachments.test.ts` / `attachmentBranchScoping.test.ts` still green (no regression from the M-5 path/filename change).
- **NOT** `npm run build` (L-3 Google-Fonts-at-build-time, out of scope).
- Review: inline only (independent Opus review offered and declined for a one-file surgical fix).
- Live verification against real `erp-lfd`: **deliberately skipped**, per decision. Exercising the H-2 guard live would require a complete-replacement Phase 39 override that briefly wipes all production `branch_manager` capabilities, and the erp-lfd Storage bucket is still unprovisioned (documented), so the positive upload path can't complete live regardless. The test-first emulator suite is the proof of record.

## Out-of-scope observation (not fixed)
`src/lib/attachments/capabilityMap.ts` lines 18–25 carry a now-**stale comment** claiming `GET /api/attachments/[id]` "does not also check the attachment's stored `branchId`" — it has since Phase 42's M-1 work. Documentation drift only; flagged for a future cleanup, not touched here.

## Still open in the register
H-6, M-2, M-3, M-4, M-6, M-7, M-8, M-9, M-11, M-12, and the L-series remain (Phase 44.1 / Phase 45). M-8, M-11, and the outstanding M-2 still have no description recovered from the repo — their text is needed before planning that tail.
