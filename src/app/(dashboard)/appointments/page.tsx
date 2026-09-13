import { redirect } from 'next/navigation'
import Button from '@/components/ui/Button'
import Link from 'next/link'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { getAppointments } from '@/lib/clinical/getAppointments'
import AppointmentsTable from '@/components/appointments/AppointmentsTable'
import PageHeader from '@/components/ui/PageHeader'
import { buttonVariants } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ doctorUid?: string }>
}) {
  const { doctorUid } = await searchParams

  let user
  try {
    user = await requireCapability('clinical.appointments.manage')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  const db = getAdminFirestore()
  const doctorsSnap = await db.collection('staff').where('role', '==', 'doctor').get()
  const doctors = doctorsSnap.docs.map((d) => {
    const data = d.data()
    return { id: d.id, name: data.name as string }
  })

  const appointments = await getAppointments({ doctorUid: doctorUid || undefined }, user)

  return (
    <div className="mt-6 space-y-6">
      <PageHeader
        title="Appointments"
        actions={
          <Link href="/appointments/new" className={cn(buttonVariants({ size: 'touch' }))}>
            Book appointment
          </Link>
        }
        filters={
          <form method="GET" className="flex items-end gap-2">
            <div>
              <label htmlFor="appointments-doctor-filter" className="block text-sm font-medium text-ink">Doctor</label>
              <select
                id="appointments-doctor-filter"
                name="doctorUid"
                defaultValue={doctorUid ?? ''}
                className="min-h-11 rounded-lg border border-mist bg-paper px-3 py-2 text-ink focus:border-marine"
              >
                <option value="">All doctors</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" variant="secondary" size="touch" className="rounded-lg px-3 text-sm">
              Filter
            </Button>
          </form>
        }
      />

      <AppointmentsTable appointments={appointments} />
    </div>
  )
}
