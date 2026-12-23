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
