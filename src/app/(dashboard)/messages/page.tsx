import { redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import ConversationList from '@/components/messaging/ConversationList'
import PageHeader from '@/components/ui/PageHeader'

export default async function MessagesPage() {
  try {
    await requireCapability('messaging.access')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  return (
    <div className="mt-6 space-y-6">
      <PageHeader title="Messages" />
      <ConversationList />
    </div>
  )
}
