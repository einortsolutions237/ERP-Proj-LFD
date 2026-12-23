import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/db/neon', () => ({
  getDb: vi.fn(() => {
    throw new Error('DATABASE_URL environment variable is not set')
  }),
}))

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

  it('still resolves without throwing when no db is injected and getDb() itself throws (DATABASE_URL unset)', async () => {
    const write = vi.fn(() => Promise.resolve())
    await expect(
      mirrorToNeon({ collection: 'branches', recordId: 'b1', op: 'insert', write })
    ).resolves.toBeUndefined()
    // write() must never even be attempted — there was no db to pass it.
    expect(write).not.toHaveBeenCalled()
  })

  it('logs the underlying cause, not the full wrapped error message with bound params', async () => {
    const stubDb = makeStubDb(() => Promise.resolve())
    const causeErr = new Error('ECONNREFUSED 127.0.0.1:5432')
    const wrappedErr = new Error('Failed query: insert into "settings" ... params: k,secretval')
    ;(wrappedErr as Error & { cause?: unknown }).cause = causeErr
    const write = vi.fn(() => Promise.reject(wrappedErr))
    await mirrorToNeon({ collection: 'settings', recordId: 'k', op: 'update', write, db: stubDb as never })
    const insertedValues = stubDb.insert.mock.results[0].value.values.mock.calls[0][0]
    expect(insertedValues.errorMessage).toBe('ECONNREFUSED 127.0.0.1:5432')
    expect(insertedValues.errorMessage).not.toContain('secretval')
  })
})
