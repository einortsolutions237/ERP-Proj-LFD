import { redirect } from 'next/navigation'
import Link from 'next/link'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { isBranchLocked } from '@/lib/auth/permissions'
import StaffTable, { type StaffRow } from '@/components/staff/StaffTable'

export default async function StaffPage() {
  let user
  try {
    user = await requireCapability('admin.staff.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const db = getAdminFirestore()
  const collection = db.collection('staff')
  const [snap, branchesSnap] = await Promise.all([
    isBranchLocked(user.role) ? collection.where('branchId', '==', user.branchId).get() : collection.get(),
    db.collection('branches').get(),
  ])
  const branchNameById = new Map(branchesSnap.docs.map((d) => [d.id, d.data().name as string]))
  const staff: StaffRow[] = snap.docs.map((d) => {
    const data = d.data()
    return {
      id: d.id,
      ...data,
      branchName: branchNameById.get(data.branchId) ?? '—',
      createdAt: data.createdAt?.toDate?.().toISOString() ?? '',
      updatedAt: data.updatedAt?.toDate?.().toISOString() ?? '',
      employment: {
        status: data.employment?.status ?? 'active',
        startDate: data.employment?.startDate?.toDate?.().toISOString() ?? data.employment?.startDate ?? '',
      },
    } as StaffRow
  })

  return (
    <div className="mt-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold text-ink">Staff</h1>
        <Link href="/staff/new" className="rounded-lg bg-marine px-3 py-2 text-paper transition-opacity duration-200 disabled:opacity-50">
          Add staff member
        </Link>
      </div>
      <StaffTable staff={staff} />
    </div>
  )
}
