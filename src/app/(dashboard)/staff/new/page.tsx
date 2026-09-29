import { redirect } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import StaffForm from '@/components/staff/StaffForm'
import PageHeader from '@/components/ui/PageHeader'

export default async function NewStaffPage() {
  try {
    await requireCapability('admin.staff.create')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  // Unfiltered on purpose: every role that holds admin.staff.create
  // (ADMIN_HR: super_admin/admin/hr_admin) is org-wide, never branch-locked,
  // so there is no "own branch only" case to narrow this to.
  const branchesSnap = await getAdminFirestore().collection('branches').get()
  const branches = branchesSnap.docs
    .map((d) => ({ id: d.id, name: d.data().name as string }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="max-w-4xl mx-auto mt-12 space-y-6">
      <PageHeader title="Add staff member" />
      <StaffForm mode="create" branches={branches} />
    </div>
  )
}
