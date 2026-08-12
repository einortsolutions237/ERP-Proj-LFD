import { NextResponse } from 'next/server'
import { requireCapability, AuthError } from '@/lib/auth/server-guard'
import { getPatientIntake } from '@/lib/clinical/getPatientIntake'
import { isBoundedString } from '@/lib/validation'

export async function GET(request: Request) {
  try {
    const user = await requireCapability('clinical.intake.view')
    const { searchParams } = new URL(request.url)
    const customerId = searchParams.get('customerId')
    if (!isBoundedString(customerId)) {
      return NextResponse.json({ error: 'customerId is required and must be at most 500 characters' }, { status: 400 })
    }
    const intake = await getPatientIntake(customerId, user)
    return NextResponse.json(intake)
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
