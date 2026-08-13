import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { getSessionUser } from '@/lib/auth/server-guard'
import { demoActorCookieOptions } from '@/lib/auth/session'
import NavShell from '@/components/layout/NavShell'
import ToastProvider from '@/components/ui/ToastProvider'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Middleware (Task 5) only checked cookie presence. This is the actual
  // data-bearing check — verifies the session cookie and resolves the user.
  const user = await getSessionUser()
  if (!user) redirect('/login')

  const cookieStore = await cookies()
  const isDemoView = Boolean(cookieStore.get(demoActorCookieOptions().name)?.value)

  return (
    <ToastProvider>
      <NavShell user={user} isDemoView={isDemoView}>{children}</NavShell>
    </ToastProvider>
  )
}
