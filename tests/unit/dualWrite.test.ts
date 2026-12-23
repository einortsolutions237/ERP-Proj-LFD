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
