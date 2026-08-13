import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { getSessionUser } from '@/lib/auth/server-guard'
import { demoActorCookieOptions } from '@/lib/auth/session'
import { getBranchName } from '@/lib/branches/getBranchName'
import NavShell from '@/components/layout/NavShell'
import ToastProvider from '@/components/ui/ToastProvider'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Middleware (Task 5) only checked cookie presence. This is the actual
  // data-bearing check — verifies the session cookie and resolves the user.
  const user = await getSessionUser()
  if (!user) redirect('/login')

  const cookieStore = await cookies()
  const isDemoView = Boolean(cookieStore.get(demoActorCookieOptions().name)?.value)
  // Sidebar collapse is a UI preference persisted in a plain cookie. Read it
  // server-side and pass the initial value down so the sidebar's first client
  // render matches the server (no hydration flash). The client toggle writes
  // this same cookie (see Sidebar.tsx).
  const initialSidebarCollapsed = cookieStore.get('sidebar_collapsed')?.value === '1'
  // Resolve the session branch's display name server-side (Admin SDK) so the
  // header's display-only BranchSwitcher shows a real name, not the raw id.
  const branchName = await getBranchName(user.branchId)

  return (
    <ToastProvider>
      <NavShell user={user} isDemoView={isDemoView} initialSidebarCollapsed={initialSidebarCollapsed} branchName={branchName}>{children}</NavShell>
    </ToastProvider>
  )
}
