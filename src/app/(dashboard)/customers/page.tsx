import { redirect } from 'next/navigation'
import Link from 'next/link'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { hasEffectiveCapability } from '@/lib/auth/permissions'
import CustomerTable, { type CustomerRow } from '@/components/customers/CustomerTable'
import PageHeader from '@/components/ui/PageHeader'
import { buttonVariants } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

export default async function CustomersPage() {
  let user
  try {
    user = await requireCapability('crm.customer.view')
  } catch (err) {
    if (err instanceof AuthError) redirect('/dashboard?error=not-authorized')
    throw err
  }

  // Unfiltered on purpose: customers are an org-wide collection, not
  // branch-scoped (same reasoning as products/suppliers/branches).
  const snap = await getAdminFirestore().collection('customers').get()
  const customers: CustomerRow[] = snap.docs.map((d) => {
    const data = d.data()
    return {
      id: d.id,
      name: data.name,
      phone: data.phone,
      email: data.email ?? null,
    }
  })

  const canCreate = hasEffectiveCapability(user, 'crm.customer.create')

  return (
    <div className="mt-6 space-y-6">
      <PageHeader
        title="Customers"
        description="Manage customer relationships and purchase history."
        actions={
          canCreate ? (
            <Link href="/customers/new" className={cn(buttonVariants())}>
              Add customer
            </Link>
          ) : undefined
        }
      />
      <CustomerTable customers={customers} />
    </div>
  )
}
