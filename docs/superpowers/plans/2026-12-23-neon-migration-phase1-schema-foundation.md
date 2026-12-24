# Neon Migration Phase 1: Schema Foundation + Group 1 Dual-Write — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the Neon/Postgres data layer (Drizzle schema, connection module, migration tooling) and bring the five lowest-risk Firestore collections (`branches`, `suppliers`, `products`, `services`, `settings`) onto dual-write, so every create/edit/delete against them is mirrored into Neon while Firestore remains the system of record.

**Architecture:** A new `src/lib/db/` module holds the Neon connection (Drizzle over a pooled `pg` client), one schema file per table, and a `mirrorToNeon()` write-through helper. Each existing Firestore write route calls `mirrorToNeon()` immediately after its Firestore write commits; a Neon failure is logged to a new `migration_sync_failures` table and never fails the user-facing request. A backfill script copies existing history into Neon per the dry-run/execute pattern already established by `scripts/wipe-sales-treatment-data.js`, and a reconciliation script verifies Firestore and Neon agree.

**Tech Stack:** Drizzle ORM, `pg` (node-postgres) against Neon's pooled (transaction-mode) connection string, `drizzle-kit` for migrations. No read cutover and no Firestore-write removal happen in this phase — per the spec's sequencing, those follow only after a confidence period this phase does not cover.

**Spec:** `docs/superpowers/specs/2026-12-23-firebase-to-neon-migration-design.md`

## Global Constraints

- Firestore remains the source of truth for every collection touched in this phase — no read path changes, no Firestore-write removal.
- A Neon write failure must never fail, slow visibly, or roll back the user-facing Firestore write (Global Constraint from the spec's "Dual-Write Mechanism" section).
- No Postgres Row-Level Security — Neon credentials are server-only env vars, same access model as today's Firebase Admin SDK credentials (spec Decision 3).
- `createdAt`/`updatedAt`-equivalent columns are server-set, never accepted from a request body (mirrors every existing route's own rule).
- Firebase Auth and all capability checks (`requireCapability`) are untouched — this phase only adds a second write destination.
- New env var: `DATABASE_URL` (Neon pooled connection string), following the same "no hardcoded fallback value" rule this project already applies to `FIREBASE_ADMIN_*` vars.

## Review Focus

- **A Neon outage/unreachable database during a write** — the Firestore write must still succeed and the route must still return its normal success response; only a `migration_sync_failures` row (or, if even that insert fails, a server log) should result. Task 5's tests pin this.
- **`mirrorToNeon` itself throwing** — if the helper's own internal error handling has a bug, it must never propagate out and turn a successful Firestore write into a 500 response. Task 5's tests pin this with a stub `db` whose `insert()` also throws.
- **An edit that doesn't touch every field** — Postgres `UPDATE` must only set the columns the Firestore `PATCH` actually changed, not silently null out omitted fields, mirroring each route's existing `EDITABLE_FIELDS`/`'field' in body` pattern. Tasks 6–9's tests pin this per collection.
- **A delete racing a Neon failure leaving a Postgres row the Firestore doc no longer has** — covered by the same `mirrorToNeon` failure path (logged, not retried inline); the reconciliation script (Task 12) is the actual backstop that surfaces this drift, not a silent gap.
- **Settings' doc-ID-is-the-key shape** — `settings`'s Firestore collection uses the setting's `key` as the document ID with no auto-generated ID (see `src/app/api/settings/route.ts`); the Neon `settings` table must use `key` as its primary key too, not a separate auto-generated `id`, or the backfill/reconciliation scripts will not be able to match rows 1:1. Task 2 and Task 10 both pin this.

---

### Task 1: Neon connection module and Drizzle config

**Files:**
- Create: `src/lib/db/neon.ts`
- Create: `drizzle.config.ts`
- Modify: `package.json` (add `drizzle-orm`, `pg`, `drizzle-kit`, `@types/pg`)
- Test: `tests/unit/neonConnection.test.ts`

**Interfaces:**
- Produces: `getDb(): NodePgDatabase` — a lazy singleton Drizzle instance, exported from `src/lib/db/neon.ts`. Every later task imports `getDb` from this module, mirroring `getAdminFirestore()`'s own lazy-singleton shape in `src/lib/firebase/admin.ts`.

- [ ] **Step 1: Install dependencies**

Run: `npm install drizzle-orm pg && npm install -D drizzle-kit @types/pg`

- [ ] **Step 2: Write the failing test**

```ts
// tests/unit/neonConnection.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest'

describe('getDb', () => {
  const originalUrl = process.env.DATABASE_URL

  beforeEach(() => {
    delete process.env.DATABASE_URL
  })

  afterEach(() => {
    if (originalUrl) process.env.DATABASE_URL = originalUrl
  })

  it('throws a clear error when DATABASE_URL is unset', async () => {
    const { getDb } = await import('@/lib/db/neon')
    expect(() => getDb()).toThrow('DATABASE_URL environment variable is not set')
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/unit/neonConnection.test.ts`
Expected: FAIL with "Cannot find module '@/lib/db/neon'" or similar

- [ ] **Step 4: Implement `getDb(): NodePgDatabase<typeof schema>` in `src/lib/db/neon.ts`**

```ts
import { Pool } from 'pg'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import * as schema from './schema'

let pool: Pool | undefined
let db: NodePgDatabase<typeof schema> | undefined

export function getDb(): NodePgDatabase<typeof schema> {
  if (db) return db
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL environment variable is not set')
  }
  pool = new Pool({ connectionString: process.env.DATABASE_URL })
  db = drizzle(pool, { schema })
  return db
}
```

This imports `./schema`, which Task 2 creates — this task's test only exercises the unset-env-var path, so it does not require Task 2's file to exist with real content, but the import line itself does. Create `src/lib/db/schema/index.ts` as an empty `export {}` placeholder in this task if Task 2 has not yet run, so the import resolves.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/unit/neonConnection.test.ts`
Expected: PASS

- [ ] **Step 6: Create `drizzle.config.ts`**

```ts
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/lib/db/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
})
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/db/neon.ts drizzle.config.ts package.json package-lock.json tests/unit/neonConnection.test.ts
git commit -m "feat(db): add Neon/Drizzle connection module"
```

---

### Task 2: Drizzle schema for Group 1 tables + migration_sync_failures

**Files:**
- Create: `src/lib/db/schema/branches.ts`
- Create: `src/lib/db/schema/suppliers.ts`
- Create: `src/lib/db/schema/products.ts`
- Create: `src/lib/db/schema/services.ts`
- Create: `src/lib/db/schema/settings.ts`
- Create: `src/lib/db/schema/migrationSyncFailures.ts`
- Create: `src/lib/db/schema/index.ts`
- Test: none (pure schema declarations; verified by Task 3's `drizzle-kit generate` producing valid SQL with no errors)

**Interfaces:**
- Consumes: the five Firestore type shapes already defined in `src/lib/types/branch.ts`, `supplier.ts`, `product.ts`, `service.ts`, `settings.ts` (read directly during planning — field names/types below are copied from them).
- Produces: Drizzle table objects `branches`, `suppliers`, `products`, `services`, `settings`, `migrationSyncFailures`, all re-exported from `src/lib/db/schema/index.ts`. Task 4's mappers and Tasks 6–10's route wiring both import these by these exact names.

- [ ] **Step 1: Define `branches` table in `src/lib/db/schema/branches.ts`**

```ts
import { pgTable, text, boolean, timestamp } from 'drizzle-orm/pg-core'

export const branches = pgTable('branches', {
  id: text('id').primaryKey(), // reuses the Firestore doc ID verbatim
  name: text('name').notNull(),
  address: text('address').notNull(),
  phone: text('phone'),
  active: boolean('active').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})
```

- [ ] **Step 2: Define `suppliers` table in `src/lib/db/schema/suppliers.ts`**

`contact` is a nested `{phone, email, address}` object in Firestore with no relational query need — store it as `jsonb`:

```ts
import { pgTable, text, jsonb, timestamp } from 'drizzle-orm/pg-core'

export interface SupplierContact {
  phone: string | null
  email: string | null
  address: string | null
}

export const suppliers = pgTable('suppliers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  contact: jsonb('contact').$type<SupplierContact>().notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})
```

- [ ] **Step 3: Define `products` table in `src/lib/db/schema/products.ts`**

`supplierId` is a real foreign key per the spec's "relational tables with real foreign keys" decision:

```ts
import { pgTable, text, numeric, boolean, timestamp } from 'drizzle-orm/pg-core'
import { suppliers } from './suppliers'

export const products = pgTable('products', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  sku: text('sku').notNull().unique(),
  category: text('category').notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
  price: numeric('price', { precision: 14, scale: 2 }).notNull(),
  supplierId: text('supplier_id').references(() => suppliers.id),
  reorderThreshold: numeric('reorder_threshold', { precision: 14, scale: 2 }).notNull(),
  active: boolean('active').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})
```

- [ ] **Step 4: Define `services` table in `src/lib/db/schema/services.ts`**

```ts
import { pgTable, text, numeric, integer, boolean, timestamp } from 'drizzle-orm/pg-core'

export const services = pgTable('services', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  price: numeric('price', { precision: 14, scale: 2 }).notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  description: text('description'),
  active: boolean('active').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})
```

- [ ] **Step 5: Define `settings` table in `src/lib/db/schema/settings.ts`**

Per Review Focus: `key` is the primary key (mirrors Firestore's doc-ID-is-the-key shape), not a separate generated `id`.

```ts
import { pgTable, text, jsonb, timestamp } from 'drizzle-orm/pg-core'

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<string | number | boolean>().notNull(),
  branchId: text('branch_id'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  updatedBy: text('updated_by').notNull(),
})
```

- [ ] **Step 6: Define `migration_sync_failures` table in `src/lib/db/schema/migrationSyncFailures.ts`**

```ts
import { pgTable, text, timestamp, serial } from 'drizzle-orm/pg-core'

export const migrationSyncFailures = pgTable('migration_sync_failures', {
  id: serial('id').primaryKey(),
  collection: text('collection').notNull(),
  recordId: text('record_id').notNull(),
  op: text('op').notNull(), // 'insert' | 'update' | 'delete'
  errorMessage: text('error_message').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
})
```

- [ ] **Step 7: Barrel-export everything from `src/lib/db/schema/index.ts`**

```ts
export * from './branches'
export * from './suppliers'
export * from './products'
export * from './services'
export * from './settings'
export * from './migrationSyncFailures'
```

- [ ] **Step 8: Run `tsc --noEmit` to confirm the schema files and Task 1's `getDb` still typecheck together**

Run: `npx tsc --noEmit`
Expected: no new errors

- [ ] **Step 9: Commit**

```bash
git add src/lib/db/schema
git commit -m "feat(db): define Drizzle schema for Group 1 tables"
```

---

### Task 3: Generate and apply the Neon migration

**Files:**
- Create: `drizzle/0000_*.sql` (generated, exact filename chosen by drizzle-kit)
- Create: `scripts/apply-neon-migration.js`

**Interfaces:**
- Consumes: `drizzle.config.ts` and `src/lib/db/schema/index.ts` from Tasks 1–2.
- Produces: six live tables in the real Neon database (`branches`, `suppliers`, `products`, `services`, `settings`, `migration_sync_failures`), confirmed to exist before any later task depends on them.

**Prerequisite (infrastructure, not code):** a real Neon project and database must already exist, with its pooled (transaction-mode) connection string set as `DATABASE_URL` in `.env.local` for local work and as a Vercel environment variable for production. Provisioning the Neon project itself is an operator action for the user, the same way Firebase Storage bucket provisioning was in this project's earlier history — this task cannot create the Neon project, only run migrations against one that already exists.

- [ ] **Step 1: Generate the SQL migration from the schema**

Run: `npx drizzle-kit generate`
Expected: a new file under `drizzle/` containing `CREATE TABLE` statements for all six tables, with no errors. If this step errors, the schema files from Task 2 have a mistake — fix those files, not this one.

- [ ] **Step 2: Write `scripts/apply-neon-migration.js`**

Mirror the existing admin-script pattern (`scripts/wipe-sales-treatment-data.js`'s `.env.local` loader) for consistency, but using `drizzle-kit`'s programmatic migrator against `DATABASE_URL`:

```js
const fs = require('fs'); const path = require('path')
for (const line of fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (!m) continue
  let v = m[2]; if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1); process.env[m[1]] = v
}
const { drizzle } = require('drizzle-orm/node-postgres')
const { migrate } = require('drizzle-orm/node-postgres/migrator')
const { Pool } = require('pg')

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL })
  const db = drizzle(pool)
  await migrate(db, { migrationsFolder: './drizzle' })
  console.log('Migration applied.')
  await pool.end()
}

main().catch((err) => { console.error(err); process.exit(1) })
```

- [ ] **Step 3: Run the migration against the real Neon database**

Run: `node scripts/apply-neon-migration.js`
Expected: "Migration applied." with no errors. Requires `DATABASE_URL` to already be set in `.env.local` per this task's prerequisite.

- [ ] **Step 4: Verify the tables exist**

Run a one-off check (e.g. via `psql "$DATABASE_URL" -c "\dt"` or a short Node script using the same connection) and confirm all six table names are present.
Expected: `branches`, `suppliers`, `products`, `services`, `settings`, `migration_sync_failures` all listed.

- [ ] **Step 5: Commit**

```bash
git add drizzle scripts/apply-neon-migration.js
git commit -m "feat(db): generate and apply initial Neon migration"
```

---

### Task 4: Firestore → Neon row mappers (pure functions)

**Files:**
- Create: `src/lib/db/mappers.ts`
- Test: `tests/unit/dbMappers.test.ts`

**Interfaces:**
- Consumes: `Branch`, `Supplier`, `Product`, `Service`, `SystemSetting` types from `src/lib/types/{branch,supplier,product,service,settings}.ts`; `SupplierContact` from `src/lib/db/schema/suppliers.ts` (Task 2).
- Produces: `mapBranchToRow(id: string, data: Branch): typeof branches.$inferInsert`, `mapSupplierToRow(id: string, data: Supplier): typeof suppliers.$inferInsert`, `mapProductToRow(id: string, data: Product): typeof products.$inferInsert`, `mapServiceToRow(id: string, data: Service): typeof services.$inferInsert`, `mapSettingToRow(data: SystemSetting): typeof settings.$inferInsert`, `toNumericString(value: number): string` — all exported from `src/lib/db/mappers.ts`. Tasks 6–10's route wiring and Task 11's backfill script both call these by these exact names.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/unit/dbMappers.test.ts
import { describe, it, expect } from 'vitest'
import { mapBranchToRow, mapSupplierToRow, mapProductToRow, mapServiceToRow, mapSettingToRow } from '@/lib/db/mappers'

describe('mapBranchToRow', () => {
  it('converts a Firestore Timestamp-bearing doc into a Neon insert row', () => {
    const createdAt = { toDate: () => new Date('2026-01-01T00:00:00Z') } as FirebaseFirestore.Timestamp
    const updatedAt = { toDate: () => new Date('2026-01-02T00:00:00Z') } as FirebaseFirestore.Timestamp
    const row = mapBranchToRow('branch-1', {
      id: 'branch-1', name: 'Main', address: '123 St', phone: null, active: true, createdAt, updatedAt,
    })
    expect(row).toEqual({
      id: 'branch-1', name: 'Main', address: '123 St', phone: null, active: true,
      createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-02T00:00:00Z'),
    })
  })
})

describe('mapSupplierToRow', () => {
  it('passes the contact object through as-is', () => {
    const ts = { toDate: () => new Date('2026-01-01T00:00:00Z') } as FirebaseFirestore.Timestamp
    const row = mapSupplierToRow('sup-1', {
      id: 'sup-1', name: 'Acme', contact: { phone: '123', email: null, address: null }, notes: null,
      createdAt: ts, updatedAt: ts,
    })
    expect(row.contact).toEqual({ phone: '123', email: null, address: null })
  })
})

describe('mapProductToRow', () => {
  it('converts numeric fields to strings for the numeric() column type', () => {
    const ts = { toDate: () => new Date('2026-01-01T00:00:00Z') } as FirebaseFirestore.Timestamp
    const row = mapProductToRow('prod-1', {
      id: 'prod-1', name: 'Widget', sku: 'W-1', category: 'Widgets', unitCost: 5, price: 10,
      supplierId: null, reorderThreshold: 2, active: true, createdAt: ts, updatedAt: ts,
    })
    expect(row.unitCost).toBe('5')
    expect(row.price).toBe('10')
    expect(row.reorderThreshold).toBe('2')
  })
})

describe('mapServiceToRow', () => {
  it('maps durationMinutes straight through as an integer', () => {
    const ts = { toDate: () => new Date('2026-01-01T00:00:00Z') } as FirebaseFirestore.Timestamp
    const row = mapServiceToRow('svc-1', {
      id: 'svc-1', name: 'Consult', category: 'Medical', price: 20, durationMinutes: 30,
      description: null, active: true, createdAt: ts, updatedAt: ts,
    })
    expect(row.durationMinutes).toBe(30)
  })
})

describe('mapSettingToRow', () => {
  it('uses key as the row identity, matching the Firestore doc-ID-is-the-key shape', () => {
    const ts = { toDate: () => new Date('2026-01-01T00:00:00Z') } as FirebaseFirestore.Timestamp
    const row = mapSettingToRow({ key: 'tax.rate', value: 0, branchId: null, updatedAt: ts, updatedBy: 'uid-1' })
    expect(row.key).toBe('tax.rate')
    expect(row.value).toBe(0)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/dbMappers.test.ts`
Expected: FAIL with "Cannot find module '@/lib/db/mappers'"

- [ ] **Step 3: Implement the five mapper functions in `src/lib/db/mappers.ts`**

Export a small helper alongside the five mappers: `export function toNumericString(value: number): string { return String(value) }`. Use it inside `mapProductToRow` for `unitCost`/`price`/`reorderThreshold` and inside `mapServiceToRow` for `price` — Drizzle's `numeric()` columns accept/return strings at the driver level, and this is the one non-obvious conversion in this task; every other field maps straight across. `Firestore.Timestamp` fields convert via `.toDate()`. Task 8 imports `toNumericString` directly rather than duplicating `String(...)` conversions inline.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/dbMappers.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/db/mappers.ts tests/unit/dbMappers.test.ts
git commit -m "feat(db): add Firestore-to-Neon row mappers for Group 1 collections"
```

---

### Task 5: `mirrorToNeon` write-through helper

**Files:**
- Create: `src/lib/db/dualWrite.ts`
- Test: `tests/unit/dualWrite.test.ts`

**Interfaces:**
- Consumes: `migrationSyncFailures` table from `src/lib/db/schema/index.ts` (Task 2); `getDb` from `src/lib/db/neon.ts` (Task 1).
- Produces: `mirrorToNeon(params: { collection: string; recordId: string; op: 'insert' | 'update' | 'delete'; write: (db: NodePgDatabase) => Promise<void>; db?: NodePgDatabase }): Promise<void>` — exported from `src/lib/db/dualWrite.ts`. Tasks 6–10's route wiring call this after every Firestore write; the optional `db` parameter (defaulting to `getDb()`) is what lets this task's own tests, and Tasks 6–10's tests, inject a stub without a live Neon connection.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/unit/dualWrite.test.ts
import { describe, it, expect, vi } from 'vitest'
import { mirrorToNeon } from '@/lib/db/dualWrite'

function makeStubDb(insertImpl: () => Promise<unknown>) {
  return { insert: vi.fn(() => ({ values: vi.fn(insertImpl) })) }
}

describe('mirrorToNeon', () => {
  it('does not touch migration_sync_failures when the write succeeds', async () => {
    const stubDb = makeStubDb(() => Promise.resolve())
    const write = vi.fn(() => Promise.resolve())
    await mirrorToNeon({ collection: 'branches', recordId: 'b1', op: 'insert', write, db: stubDb as never })
    expect(write).toHaveBeenCalledWith(stubDb)
    expect(stubDb.insert).not.toHaveBeenCalled()
  })

  it('logs to migration_sync_failures and resolves without throwing when the write fails', async () => {
    const stubDb = makeStubDb(() => Promise.resolve())
    const write = vi.fn(() => Promise.reject(new Error('connection refused')))
    await expect(
      mirrorToNeon({ collection: 'branches', recordId: 'b1', op: 'update', write, db: stubDb as never })
    ).resolves.toBeUndefined()
    expect(stubDb.insert).toHaveBeenCalled()
  })

  it('still resolves without throwing when the migration_sync_failures insert itself also fails', async () => {
    const stubDb = makeStubDb(() => Promise.reject(new Error('insert also failed')))
    const write = vi.fn(() => Promise.reject(new Error('connection refused')))
    await expect(
      mirrorToNeon({ collection: 'branches', recordId: 'b1', op: 'delete', write, db: stubDb as never })
    ).resolves.toBeUndefined()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/dualWrite.test.ts`
Expected: FAIL with "Cannot find module '@/lib/db/dualWrite'"

- [ ] **Step 3: Implement `mirrorToNeon` in `src/lib/db/dualWrite.ts`**

```ts
import { getDb } from './neon'
import { migrationSyncFailures } from './schema'

export async function mirrorToNeon(params: {
  collection: string
  recordId: string
  op: 'insert' | 'update' | 'delete'
  write: (db: ReturnType<typeof getDb>) => Promise<void>
  db?: ReturnType<typeof getDb>
}): Promise<void> {
  const db = params.db ?? getDb()
  try {
    await params.write(db)
  } catch (err) {
    try {
      await db.insert(migrationSyncFailures).values({
        collection: params.collection,
        recordId: params.recordId,
        op: params.op,
        errorMessage: err instanceof Error ? err.message : String(err),
        createdAt: new Date(),
      })
    } catch (loggingErr) {
      console.error('mirrorToNeon: failed to log sync failure', { originalError: err, loggingErr })
    }
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/dualWrite.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/db/dualWrite.ts tests/unit/dualWrite.test.ts
git commit -m "feat(db): add mirrorToNeon write-through helper with failure logging"
```

---

### Task 6: Wire dual-write into `branches` routes

**Files:**
- Modify: `src/app/api/branches/route.ts` (POST)
- Modify: `src/app/api/branches/[id]/route.ts` (PATCH, DELETE)
- Test: `tests/integration/branchesDualWrite.test.ts`

**Interfaces:**
- Consumes: `mirrorToNeon` (Task 5), `mapBranchToRow` (Task 4), `branches` Drizzle table (Task 2).

- [ ] **Step 1: Write the failing tests**

The mock below makes `mirrorToNeon` actually invoke the route's `write` callback against a capturing stub Drizzle db, so the tests can assert on exactly which columns each route passes to `.set()` — a shallow "was `mirrorToNeon` called" mock cannot pin the "partial edit only touches changed fields" Review Focus item, because that bug lives inside the `write` closure the shallow mock never runs. Every later task (7–9) reuses this exact mock shape.

```ts
// tests/integration/branchesDualWrite.test.ts
import { describe, it, expect, beforeAll, vi } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

const setCalls: Record<string, unknown>[] = []
const stubNeonDb = {
  insert: () => ({ values: () => Promise.resolve() }),
  update: () => ({
    set: (values: Record<string, unknown>) => {
      setCalls.push(values)
      return { where: () => Promise.resolve() }
    },
  }),
  delete: () => ({ where: () => Promise.resolve() }),
}

vi.mock('@/lib/db/dualWrite', () => ({
  mirrorToNeon: vi.fn((params: { write: (db: unknown) => Promise<void> }) => params.write(stubNeonDb)),
}))

import { POST as postBranch } from '@/app/api/branches/route'
import { PATCH as patchBranch, DELETE as deleteBranch } from '@/app/api/branches/[id]/route'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { resetEmulator, seedStaff, seedBranch } from '../setup/fixtures'

function req(method: string, body?: unknown) {
  return new Request('http://localhost', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
}

describe('branches dual-write', () => {
  let adminCookie: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Seed Branch')
    adminCookie = (await seedStaff({ role: 'super_admin', branchId: branch.id, email: 'admin-branches-dw@test.local' })).sessionCookie
  })

  it('calls mirrorToNeon with op "insert" after a successful create', async () => {
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () =>
      postBranch(req('POST', { name: 'New Branch', address: '1 Main St' }))
    )
    expect(res.status).toBe(201)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'branches', op: 'insert' }))
  })

  it('calls mirrorToNeon with op "update" after a successful edit', async () => {
    const created = await (
      await withSession(adminCookie, () => postBranch(req('POST', { name: 'Edit Me', address: '2 Main St' })))
    ).json()
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () =>
      patchBranch(req('PATCH', { name: 'Edited' }), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'branches', recordId: created.id, op: 'update' }))
  })

  it('only sets the fields present in the PATCH body, not every column (Review Focus: partial edits)', async () => {
    const created = await (
      await withSession(adminCookie, () => postBranch(req('POST', { name: 'Partial Edit', address: '5 Main St' })))
    ).json()
    setCalls.length = 0
    const res = await withSession(adminCookie, () =>
      patchBranch(req('PATCH', { name: 'Partially Edited' }), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(setCalls).toHaveLength(1)
    expect(setCalls[0]).toMatchObject({ name: 'Partially Edited' })
    expect(setCalls[0]).not.toHaveProperty('address')
    expect(setCalls[0]).not.toHaveProperty('phone')
    expect(setCalls[0]).not.toHaveProperty('active')
  })

  it('calls mirrorToNeon with op "delete" after a successful delete', async () => {
    const created = await (
      await withSession(adminCookie, () => postBranch(req('POST', { name: 'Delete Me', address: '3 Main St' })))
    ).json()
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () =>
      deleteBranch(req('DELETE'), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'branches', recordId: created.id, op: 'delete' }))
  })

  it('still returns 201 when mirrorToNeon rejects (never surfaces a Neon failure to the caller)', async () => {
    vi.mocked(mirrorToNeon).mockImplementationOnce(() => Promise.reject(new Error('should never happen, but even if it did')))
    const res = await withSession(adminCookie, () =>
      postBranch(req('POST', { name: 'Resilient Branch', address: '4 Main St' }))
    )
    // mirrorToNeon itself never throws per Task 5's own contract, but this
    // guards the route against ever awaiting it in a way that would let a
    // rejection propagate if that contract were ever violated.
    expect(res.status).toBe(201)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/branchesDualWrite.test.ts`
Expected: FAIL (mirrorToNeon not called — routes don't call it yet)

- [ ] **Step 3: Wire `mirrorToNeon` into `POST` in `src/app/api/branches/route.ts`**

After `const docRef = await getAdminFirestore().collection('branches').add(branchData)` and before the `return`, add:

```ts
await mirrorToNeon({
  collection: 'branches',
  recordId: docRef.id,
  op: 'insert',
  write: (db) => db.insert(branches).values(mapBranchToRow(docRef.id, branchData as never)).then(() => {}),
})
```

Add the corresponding imports (`mirrorToNeon` from `@/lib/db/dualWrite`, `mapBranchToRow` from `@/lib/db/mappers`, `branches` from `@/lib/db/schema`).

- [ ] **Step 4: Wire `mirrorToNeon` into `PATCH` and `DELETE` in `src/app/api/branches/[id]/route.ts`**

In `PATCH`, after `await docRef.update(updates)`:

```ts
await mirrorToNeon({
  collection: 'branches',
  recordId: id,
  op: 'update',
  write: (db) => db.update(branches).set(updates as never).where(eq(branches.id, id)).then(() => {}),
})
```

In `DELETE`, after `await docRef.delete()`:

```ts
await mirrorToNeon({
  collection: 'branches',
  recordId: id,
  op: 'delete',
  write: (db) => db.delete(branches).where(eq(branches.id, id)).then(() => {}),
})
```

Add the `eq` import from `drizzle-orm` and the same `mirrorToNeon`/`branches` imports as Step 3.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/integration/branchesDualWrite.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/app/api/branches tests/integration/branchesDualWrite.test.ts
git commit -m "feat(db): dual-write branches create/edit/delete to Neon"
```

---

### Task 7: Wire dual-write into `suppliers` routes

**Files:**
- Modify: `src/app/api/suppliers/route.ts` (POST)
- Modify: `src/app/api/suppliers/[id]/route.ts` (PATCH, DELETE)
- Test: `tests/integration/suppliersDualWrite.test.ts`

**Interfaces:**
- Consumes: `mirrorToNeon` (Task 5), `mapSupplierToRow` (Task 4), `suppliers` Drizzle table (Task 2).

- [ ] **Step 1: Write the failing tests**

Reuse Task 6's exact mock shape (the `setCalls`-capturing stub Drizzle db, not a shallow `vi.fn(() => Promise.resolve())`), adapted to suppliers: `postSupplier` requires only `{ name: 'Acme Supplies' }` (contact/notes optional per the existing route). Include the same four test cases as Task 6 — insert, update, delete, and "still returns 201/200 when mirrorToNeon rejects" — plus the Review Focus partial-edit test: PATCH with only `{ name: 'Edited' }` must produce a `setCalls` entry containing `name` but not `contact` or `notes`. Use `seedStaff({ role: 'super_admin', ... })` for the session (suppliers' capability is `inventory.suppliers.manage`, which `super_admin` holds).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/suppliersDualWrite.test.ts`
Expected: FAIL (mirrorToNeon not called yet)

- [ ] **Step 3: Wire `mirrorToNeon` into `POST` in `src/app/api/suppliers/route.ts`**

Same pattern as Task 6 Step 3, using `mapSupplierToRow(docRef.id, supplierData as never)` and the `suppliers` table.

- [ ] **Step 4: Wire `mirrorToNeon` into `PATCH` and `DELETE` in `src/app/api/suppliers/[id]/route.ts`**

Same pattern as Task 6 Step 4, targeting the `suppliers` table.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/integration/suppliersDualWrite.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/app/api/suppliers tests/integration/suppliersDualWrite.test.ts
git commit -m "feat(db): dual-write suppliers create/edit/delete to Neon"
```

---

### Task 8: Wire dual-write into `products` routes

**Files:**
- Modify: `src/app/api/products/route.ts` (POST)
- Modify: `src/app/api/products/[id]/route.ts` (PATCH, DELETE)
- Test: `tests/integration/productsDualWrite.test.ts`

**Interfaces:**
- Consumes: `mirrorToNeon` (Task 5), `mapProductToRow` (Task 4), `products` Drizzle table (Task 2).

- [ ] **Step 1: Write the failing tests**

Reuse Task 6's exact mock shape, adapted to products. `POST /api/products` requires `branchId`/`quantity` in addition to the catalog fields (per the existing route) — those two drive the Firestore `productStock`/`stockMovements` writes only, **not** the Neon `products` row, which only needs the catalog fields `mapProductToRow` consumes. Include the same test cases as Task 6 (insert, update, delete, resilience-to-rejection), plus the Review Focus partial-edit test: PATCH with only `{ price: 15 }` must produce a `setCalls` entry containing `price` (as the string `'15'`, per the `numeric()` column type) but not `name`, `sku`, `category`, `unitCost`, `supplierId`, or `reorderThreshold`. Use `seedStaff({ role: 'inventory_manager', ... })` matching `tests/integration/products.test.ts`'s existing convention.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/productsDualWrite.test.ts`
Expected: FAIL (mirrorToNeon not called yet)

- [ ] **Step 3: Wire `mirrorToNeon` into `POST` in `src/app/api/products/route.ts`**

Insert the `mirrorToNeon` call after the `db.runTransaction(...)` block succeeds (not inside it — the Neon mirror is a separate, best-effort step per the Global Constraints, never part of the Firestore transaction itself), using `mapProductToRow(newProductRef.id, <the object passed to tx.set(newProductRef, ...)> as never)`.

- [ ] **Step 4: Wire `mirrorToNeon` into `PATCH` and `DELETE` in `src/app/api/products/[id]/route.ts`**

Same pattern as Task 6 Step 4, targeting the `products` table. Before building the `write` callback's `.set()` argument, convert `unitCost`/`price`/`reorderThreshold` to strings (the `numeric()` column type stores/returns strings at the driver level, exactly as Task 4's `mapProductToRow` already converts them for inserts) with a small helper exported from `src/lib/db/mappers.ts` in this task: `toNumericString(value: number): string { return String(value) }`. Go back and update Task 4's `mapProductToRow`/`mapServiceToRow` to call this same helper internally, so the conversion exists in exactly one place.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/integration/productsDualWrite.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/app/api/products tests/integration/productsDualWrite.test.ts
git commit -m "feat(db): dual-write products create/edit/delete to Neon"
```

---

### Task 9: Wire dual-write into `services` routes

**Files:**
- Modify: `src/app/api/services/route.ts` (POST)
- Modify: `src/app/api/services/[id]/route.ts` (PATCH, DELETE)
- Test: `tests/integration/servicesDualWrite.test.ts`

**Interfaces:**
- Consumes: `mirrorToNeon` (Task 5), `mapServiceToRow` (Task 4), `services` Drizzle table (Task 2).

- [ ] **Step 1: Write the failing tests**

Reuse Task 6's exact mock shape, adapted to services (`seedStaff({ role: 'inventory_manager', ... })`, capability `inventory.catalog.manage`). Include the same test cases as Task 6 (insert, update, delete, resilience-to-rejection), plus the Review Focus partial-edit test: PATCH with only `{ durationMinutes: 45 }` must produce a `setCalls` entry containing `durationMinutes` but not `name`, `category`, `price`, or `description`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/integration/servicesDualWrite.test.ts`
Expected: FAIL (mirrorToNeon not called yet)

- [ ] **Step 3: Wire `mirrorToNeon` into `POST` in `src/app/api/services/route.ts`**

Same pattern as Task 6 Step 3, using `mapServiceToRow(docRef.id, serviceData as never)` and the `services` table.

- [ ] **Step 4: Wire `mirrorToNeon` into `PATCH` and `DELETE` in `src/app/api/services/[id]/route.ts`**

Same pattern as Task 6 Step 4, targeting the `services` table (`price` needs the same numeric-to-string conversion as products' `price`).

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/integration/servicesDualWrite.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/app/api/services tests/integration/servicesDualWrite.test.ts
git commit -m "feat(db): dual-write services create/edit/delete to Neon"
```

---

### Task 10: Wire dual-write into `settings` route

**Files:**
- Modify: `src/app/api/settings/route.ts` (the shared `upsert` function used by both `POST` and `PATCH`)
- Test: `tests/integration/settingsDualWrite.test.ts`

**Interfaces:**
- Consumes: `mirrorToNeon` (Task 5), `mapSettingToRow` (Task 4), `settings` Drizzle table (Task 2).

- [ ] **Step 1: Write the failing tests**

```ts
// tests/integration/settingsDualWrite.test.ts
import { describe, it, expect, beforeAll, vi } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()
vi.mock('@/lib/db/dualWrite', () => ({ mirrorToNeon: vi.fn(() => Promise.resolve()) }))

import { POST as postSetting } from '@/app/api/settings/route'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { resetEmulator, seedStaff, seedBranch } from '../setup/fixtures'

function req(body: unknown) {
  return new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

describe('settings dual-write', () => {
  let adminCookie: string

  beforeAll(async () => {
    await resetEmulator()
    const branch = await seedBranch('Seed Branch')
    adminCookie = (await seedStaff({ role: 'super_admin', branchId: branch.id, email: 'admin-settings-dw@test.local' })).sessionCookie
  })

  it('calls mirrorToNeon with op "update" on upsert, using the key as recordId', async () => {
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(adminCookie, () => postSetting(req({ key: 'tax.rate', value: 0 })))
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'settings', recordId: 'tax.rate', op: 'update' }))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/settingsDualWrite.test.ts`
Expected: FAIL (mirrorToNeon not called yet)

- [ ] **Step 3: Wire `mirrorToNeon` into the shared `upsert` function in `src/app/api/settings/route.ts`**

After `await getAdminFirestore().collection('settings').doc(body.key).set(settingData)` and before the `return`, add:

```ts
await mirrorToNeon({
  collection: 'settings',
  recordId: body.key,
  op: 'update',
  write: (db) =>
    db
      .insert(settings)
      .values(mapSettingToRow(settingData as never))
      .onConflictDoUpdate({ target: settings.key, set: mapSettingToRow(settingData as never) })
      .then(() => {}),
})
```

This is always an `'update'` op for Neon regardless of whether Firestore considered it a create or edit, matching the design's own description of `settings` as a key-value store where "create and edit are the same operation" — a true SQL upsert (`onConflictDoUpdate`) mirrors that exactly.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/settingsDualWrite.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/app/api/settings tests/integration/settingsDualWrite.test.ts
git commit -m "feat(db): dual-write settings upserts to Neon"
```

---

### Task 11: Backfill script for Group 1 collections

**Files:**
- Create: `scripts/backfill-neon-group1.js`

**Interfaces:**
- Consumes: the same `.env.local`-loading pattern and `BatchWriter`-equivalent dry-run/execute shape as `scripts/wipe-sales-treatment-data.js`; `mapBranchToRow`/`mapSupplierToRow`/`mapProductToRow`/`mapServiceToRow`/`mapSettingToRow` logic (Task 4) — since this is a plain Node script, not a TypeScript module, re-implement the same five conversions inline rather than importing the TS module directly (matching how `wipe-sales-treatment-data.js` is already plain JS with no TS imports).

- [ ] **Step 1: Write `scripts/backfill-neon-group1.js`**

Structure: load `.env.local` (copy the existing loader block verbatim from `scripts/wipe-sales-treatment-data.js`), read all five Firestore collections (`branches`, `suppliers`, `products`, `services`, `settings`) in parallel, print a dry-run summary of how many rows of each will be inserted, and on `--execute` perform a Drizzle (or raw `pg`) bulk insert per collection using `onConflictDoNothing` on the primary key (so a second run is safe to re-execute without duplicating rows — this script is meant to run once per collection before dual-write starts for it, but should not corrupt state if re-run).

```js
const EXECUTE = process.argv.includes('--execute')
const DRY_RUN = !EXECUTE
// ... load .env.local as in wipe-sales-treatment-data.js ...
// ... initialize Firebase Admin (as in wipe-sales-treatment-data.js) ...
// ... initialize a `pg` Pool + drizzle `db` using DATABASE_URL ...

async function main() {
  const [branchesSnap, suppliersSnap, productsSnap, servicesSnap, settingsSnap] = await Promise.all([
    db_firestore.collection('branches').get(),
    db_firestore.collection('suppliers').get(),
    db_firestore.collection('products').get(),
    db_firestore.collection('services').get(),
    db_firestore.collection('settings').get(),
  ])
  console.log('--- Rows to backfill ---')
  console.log('branches:', branchesSnap.size)
  console.log('suppliers:', suppliersSnap.size)
  console.log('products:', productsSnap.size)
  console.log('services:', servicesSnap.size)
  console.log('settings:', settingsSnap.size)
  if (DRY_RUN) { console.log('Dry run only — nothing was written. Re-run with --execute to apply.'); return }
  // ... bulk insert each collection's mapped rows with onConflictDoNothing ...
}

main().catch((err) => { console.error(err); process.exit(1) })
```

- [ ] **Step 2: Dry-run against real `erp-lfd`/Neon and confirm the printed counts look right**

Run: `node scripts/backfill-neon-group1.js --dry-run`
Expected: one count per collection, matching what's visible in the Firestore console for each.

- [ ] **Step 3: Execute the backfill**

Run: `node scripts/backfill-neon-group1.js --execute`
Expected: "Done" with a row count per collection, no errors.

- [ ] **Step 4: Commit**

```bash
git add scripts/backfill-neon-group1.js
git commit -m "feat(db): add Group 1 Firestore-to-Neon backfill script"
```

---

### Task 12: Reconciliation script for Group 1 collections

**Files:**
- Create: `scripts/verify-neon-group1.js`

**Interfaces:**
- Consumes: the same `.env.local` loader pattern as Task 11.

- [ ] **Step 1: Write `scripts/verify-neon-group1.js`**

For each of the five collections, fetch the Firestore doc count and the Neon row count and compare; also spot-check that every Firestore doc ID exists as a Neon primary key (not just that the counts match, since two different docs could coincidentally produce the same count).

```js
// ... load .env.local, init Firebase Admin and a pg Pool as in prior scripts ...

async function verifyCollection(name, firestoreSnap, neonIds) {
  const firestoreIds = new Set(firestoreSnap.docs.map((d) => d.id))
  const neonIdSet = new Set(neonIds)
  const missingFromNeon = [...firestoreIds].filter((id) => !neonIdSet.has(id))
  const extraInNeon = [...neonIdSet].filter((id) => !firestoreIds.has(id))
  console.log(`${name}: Firestore=${firestoreIds.size} Neon=${neonIdSet.size} missingFromNeon=${missingFromNeon.length} extraInNeon=${extraInNeon.length}`)
  if (missingFromNeon.length) console.log(`  missing IDs: ${missingFromNeon.slice(0, 20).join(', ')}`)
  if (extraInNeon.length) console.log(`  extra IDs: ${extraInNeon.slice(0, 20).join(', ')}`)
}

async function main() {
  // for each of branches/suppliers/products/services/settings:
  //   const snap = await dbFirestore.collection(name).get()
  //   const { rows } = await pool.query(`SELECT ${pk} AS id FROM ${name}`)  // pk is 'id' except settings' 'key'
  //   await verifyCollection(name, snap, rows.map(r => r.id))
}

main().catch((err) => { console.error(err); process.exit(1) })
```

- [ ] **Step 2: Run against real `erp-lfd`/Neon after Task 11's backfill and confirm zero mismatches**

Run: `node scripts/verify-neon-group1.js`
Expected: `missingFromNeon=0 extraInNeon=0` for all five collections.

- [ ] **Step 3: Commit**

```bash
git add scripts/verify-neon-group1.js
git commit -m "feat(db): add Group 1 Firestore/Neon reconciliation script"
```

---

## What This Phase Does Not Do

No read path changes anywhere in the app — every page and route still reads exclusively from Firestore after this phase ships. No Firestore-write removal — Group 1's Firestore writes stay exactly as they are, dual-written alongside Neon. The "confidence period" before a later phase flips reads to Neon for Group 1, and the subsequent Firestore-write removal, are explicitly out of scope here per the spec's own sequencing note and are not estimated or scheduled by this plan.
