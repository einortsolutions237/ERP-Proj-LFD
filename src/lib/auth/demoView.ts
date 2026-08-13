import { getAdminAuth, getAdminFirestore } from '@/lib/firebase/admin'
import { SESSION_MAX_AGE_SECONDS } from '@/lib/auth/session'
import { randomBytes } from 'node:crypto'
import type { RoleId } from '@/lib/auth/permissions'

// Mints a real Firebase session cookie for `uid` via the same
// custom-token -> ID-token exchange this project's engineering
// live-verification workflow already uses (.claude/skills/verify) and
// /api/auth/login's strict path already uses for password sign-in.
// Shared by both /api/auth/demo-view (start) and
// /api/auth/demo-view/exit — both need to mint a session for a specific,
// already-known UID, never a password.
export async function mintSessionCookieForUid(uid: string): Promise<string> {
  const auth = getAdminAuth()
  const customToken = await auth.createCustomToken(uid)

  // Environment-aware, unlike /api/auth/login's hardcoded real URL — this
  // is what makes this route's own behavior testable against the
  // emulator. tests/setup/fixtures.ts's mintSessionCookie uses the same
  // emulator REST endpoint shape, but unconditionally (it's test-only
  // code that always runs against the emulator) — this is the first
  // *production* code path in this app that branches on
  // FIREBASE_AUTH_EMULATOR_HOST.
  const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY
  const url = emulatorHost
    ? `http://${emulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-key`
    : `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: customToken, returnSecureToken: true }),
  })
  if (!res.ok) {
    throw new Error(`demo-view: failed to exchange custom token (${res.status})`)
  }
  const { idToken } = await res.json()
  if (!idToken) {
    throw new Error('demo-view: no idToken in custom-token exchange response')
  }
  return auth.createSessionCookie(idToken, { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 })
}

export interface DemoSession {
  actorUid: string
  targetUid: string
  targetRole: RoleId
}

// A demoSessions/{token} doc is the server-side source of truth for an
// active demo view — the __demo_actor cookie carries only this random,
// unguessable token, never a raw UID, so a forged/guessed cookie value
// cannot be used to resolve a real account. CSPRNG (Node's crypto module),
// per this project's standing rule against Math.random() for any
// security-sensitive value.
export async function createDemoSession(session: DemoSession): Promise<string> {
  const token = randomBytes(32).toString('hex')
  await getAdminFirestore().collection('demoSessions').doc(token).set({ ...session, createdAt: new Date() })
  return token
}

const DEMO_SESSION_TOKEN_PATTERN = /^[0-9a-f]{64}$/

export async function getDemoSession(token: string): Promise<DemoSession | null> {
  if (!DEMO_SESSION_TOKEN_PATTERN.test(token)) return null
  const doc = await getAdminFirestore().collection('demoSessions').doc(token).get()
  if (!doc.exists) return null
  const data = doc.data() as DemoSession
  return { actorUid: data.actorUid, targetUid: data.targetUid, targetRole: data.targetRole }
}

export async function deleteDemoSession(token: string): Promise<void> {
  await getAdminFirestore().collection('demoSessions').doc(token).delete()
}
