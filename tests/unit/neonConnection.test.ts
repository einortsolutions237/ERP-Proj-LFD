import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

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

  it('configures the pool with connection/query timeouts and a safety error listener, so an unreachable Neon host cannot hang a request or crash the process', async () => {
    vi.resetModules()
    const onSpy = vi.fn()
    vi.doMock('pg', () => ({
      Pool: vi.fn().mockImplementation((config: Record<string, unknown>) => ({ config, on: onSpy })),
    }))
    process.env.DATABASE_URL = 'postgres://user:pass@localhost:5432/db'
    const { getDb } = await import('@/lib/db/neon')
    const { Pool } = await import('pg')
    getDb()
    const poolConfig = vi.mocked(Pool).mock.calls[0][0] as Record<string, unknown>
    expect(poolConfig.connectionTimeoutMillis).toBeTypeOf('number')
    expect(poolConfig.connectionTimeoutMillis).toBeGreaterThan(0)
    expect(poolConfig.query_timeout).toBeTypeOf('number')
    expect(poolConfig.query_timeout).toBeGreaterThan(0)
    expect(onSpy).toHaveBeenCalledWith('error', expect.any(Function))
    vi.doUnmock('pg')
  })
})
