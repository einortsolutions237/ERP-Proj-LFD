import { redirect, notFound } from 'next/navigation'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { assertBranchAccessible } from '@/lib/auth/assertBranchAccessible'
import StaffForm from '@/components/staff/StaffForm'
import PageHeader from '@/components/ui/PageHeader'
import type { Staff } from '@/lib/types/staff'

// Firestore Timestamp / Date values can't cross the Server->Client Component
// boundary as-is; normalize anything date-shaped down to a YYYY-MM-DD string
// (or pass through if it's already a string) before handing data to
// StaffForm — its <input type="date"> renders blank unless given exactly
// that format, per the HTML spec.
function toDateInputValue(value: unknown): string {
  if (!value) return ''
  if (typeof value === 'string') return value.slice(0, 10)
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString().slice(0, 10)
  }
  return ''
}

export default async function EditStaffPage({ params }: { params: Promise<{ staffId: string }> }) {
  const { staffId } = await params

  let user
  try {
    user = await requireCapability('admin.staff.edit')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const doc = await getAdminFirestore().collection('staff').doc(staffId).get()
  if (!doc.exists) notFound()

  const data = doc.data() as Staff
  assertBranchAccessible(user.role, data.branchId, user.branchId)

  // Unfiltered on purpose, same reasoning as the create page: every role
  // holding admin.staff.edit (GENERAL_MANAGER_HR) is org-wide, never
  // branch-locked.
  const branchesSnap = await getAdminFirestore().collection('branches').get()
  const branches = branchesSnap.docs
    .map((d) => ({ id: d.id, name: d.data().name as string }))
    .sort((a, b) => a.name.localeCompare(b.name))

  // Pass only the plain, serializable fields StaffForm actually renders —
  // uid/createdBy/createdAt/updatedAt are Admin-SDK/Timestamp-shaped and
  // unused by the form. branchId IS plain and used (the Branch field).
  const initial: Partial<Staff> = {
    name: data.name,
    email: data.email,
    role: data.role,
    branchId: data.branchId,
    department: data.department ?? null,
    contact: data.contact ?? { phone: null, address: null },
    emergencyContact: data.emergencyContact ?? { name: null, phone: null, relationship: null },
    qualifications: data.qualifications ?? [],
    baseSalary: data.baseSalary ?? null,
    employment: {
      status: data.employment?.status ?? 'active',
      startDate: toDateInputValue(data.employment?.startDate),
    },
  }

  return (
    <div className="max-w-4xl mx-auto mt-12 space-y-6">
      <PageHeader title="Edit staff member" />
      <StaffForm mode="edit" staffId={staffId} initial={initial} viewerRole={user.role} viewerUid={user.uid} branches={branches} />
    </div>
  )
}
