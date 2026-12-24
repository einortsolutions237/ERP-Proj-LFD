import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// End-to-end regression for Review Focus item 1 (dual-write must never
// break the Firestore-facing request) exercised through a REAL route
// handler, not just mirrorToNeon in isolation — this is the exact scenario
// a Neon outage reproduces: DATABASE_URL present or not, Neon unreachable,
// so getDb()/the write both fail. Suppliers POST is used as the
// representative route since it needs only one field.
vi.mock('@/lib/auth/server-guard', () => ({
  requireCapability: vi.fn(async () => ({ uid: 'u1', email: 'a@test.local', role: 'super_admin', branchId: null })),
  AuthError: class AuthError extends Error {
    status: number
    constructor(message: string, status: number) {
      super(message)
      this.status = status
    }
  },
}))
vi.mock('@/lib/audit/log', () => ({ writeAuditLog: vi.fn(async () => {}) }))
vi.mock('@/lib/firebase/admin', () => ({
  getAdminFirestore: vi.fn(() => ({
    collection: vi.fn(() => ({
      add: vi.fn(async (data: unknown) => ({ id: 'new-supplier-id', data })),
    })),
  })),
}))

describe('dual-write never breaks the Firestore-facing request', () => {
  const originalUrl = process.env.DATABASE_URL

  beforeEach(() => {
    delete process.env.DATABASE_URL
  })

  afterEach(() => {
    if (originalUrl) process.env.DATABASE_URL = originalUrl
  })

  it('POST /api/suppliers still returns 201 when DATABASE_URL is unset (Neon unreachable)', async () => {
    const { POST } = await import('@/app/api/suppliers/route')
    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Acme Supplies' }),
    })
    const res = await POST(request)
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.id).toBe('new-supplier-id')
  })
})
