import { vi } from 'vitest'
import { SESSION_COOKIE_NAME } from '@/lib/auth/session'

let activeCookies: Record<string, string> = {}

export function mockNextHeaders() {
  vi.mock('next/headers', () => ({
    cookies: async () => ({
      get: (name: string) => (name in activeCookies ? { name, value: activeCookies[name] } : undefined),
    }),
  }))
}

export async function withCookies<T>(cookieMap: Record<string, string>, fn: () => Promise<T>): Promise<T> {
  const previous = activeCookies
  activeCookies = cookieMap
  try {
    return await fn()
  } finally {
    activeCookies = previous
  }
}

export async function withSession<T>(sessionCookie: string | null, fn: () => Promise<T>): Promise<T> {
  return withCookies(sessionCookie ? { [SESSION_COOKIE_NAME]: sessionCookie } : {}, fn)
}
