'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import TreatmentForm from './TreatmentForm'
import LabOrderForm from './LabOrderForm'
import type { TreatmentRow } from '@/lib/clinical/getPatientTreatments'
import type { SeminarAttendanceRow } from '@/lib/clinical/getSeminarAttendance'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { Stethoscope, GraduationCap } from 'lucide-react'
import {
  DataTable,
  DataTableHead,
  DataTableHeadCell,
  DataTableBody,
  DataTableRow,
  DataTableCell,
} from '@/components/ui/DataTable'

export type { TreatmentRow }

export interface ClinicalSectionProps {
  customerId: string
  treatments: TreatmentRow[]
  canCreate: boolean
  // Whether the signed-in user holds clinical.record.create itself (a real
  // doctor, or super_admin) vs. only clinical.record.createOnBehalf — decides
  // whether TreatmentForm needs to ask which doctor dictated the entry.
  canAuthorDirectly: boolean
  doctors: { id: string; name: string }[]
  canViewClinical: boolean
  canOrderLab: boolean
  seminarAttendance: SeminarAttendanceRow[]
  canViewSeminarAttendance: boolean
}

// "Saved." confirmation dot pairs a solid brand-token dot with text-ink
// rather than text-success, since text-success alone fails WCAG AA at this
// size (~3.3:1) — the same fix applied to this module's status badges.
function SavedNote() {
  return (
    <p className="flex items-center gap-1.5 text-sm text-ink">
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-success" />
      Saved.
    </p>
  )
}

export default function ClinicalSection({
  customerId,
  treatments,
  canCreate,
  canAuthorDirectly,
  doctors,
  canViewClinical,
  canOrderLab,
  seminarAttendance,
  canViewSeminarAttendance,
}: ClinicalSectionProps) {
  const router = useRouter()
  const [isRefreshing, startTransition] = useTransition()
  const [showForm, setShowForm] = useState(false)
  const [treatmentSaved, setTreatmentSaved] = useState(false)
  const [orderingForTreatmentId, setOrderingForTreatmentId] = useState<string | null>(null)
  const [savedTreatmentId, setSavedTreatmentId] = useState<string | null>(null)

  return (
    <div className="space-y-3">
      {canViewClinical && (
        <>
          <h2 className="text-lg font-medium text-ink">Clinical record</h2>
          {treatments.length === 0 ? (
            <EmptyState
              icon={Stethoscope}
              title="No treatments recorded yet"
              description="Add a treatment below to start this patient's clinical record."
            />
          ) : (
            <div className="space-y-2">
              <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
                <DataTable>
                  <DataTableHead>
                      <DataTableHeadCell>Date</DataTableHeadCell>
                      <DataTableHeadCell>Doctor</DataTableHeadCell>
                      <DataTableHeadCell>Diagnosis</DataTableHeadCell>
                      {canOrderLab && <DataTableHeadCell align="right" />}
                  </DataTableHead>
                  <DataTableBody>
                    {treatments.map((row) => (
                      <DataTableRow key={row.id}>
                        <DataTableCell>{row.date}</DataTableCell>
                        <DataTableCell>
                          {row.doctorName}
                          {row.recordedByName && (
                            <span className="block text-xs text-slate">Entered by {row.recordedByName}</span>
                          )}
                        </DataTableCell>
                        <DataTableCell>{row.diagnosis}</DataTableCell>
                        {canOrderLab && (
                          <DataTableCell align="right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                variant="secondary"
                                size="touch"
                                onClick={() => setOrderingForTreatmentId((prev) => (prev === row.id ? null : row.id))}
                                className="rounded-lg px-3 text-xs hover:bg-mist/40"
                              >
                                Order lab test
                              </Button>
                              {savedTreatmentId === row.id && <SavedNote />}
                            </div>
                          </DataTableCell>
                        )}
                      </DataTableRow>
                    ))}
                  </DataTableBody>
                </DataTable>
              </div>
              {canOrderLab && orderingForTreatmentId && (
                <LabOrderForm
                  customerId={customerId}
                  treatmentId={orderingForTreatmentId}
                  onDone={() => {
                    setSavedTreatmentId(orderingForTreatmentId)
                    setOrderingForTreatmentId(null)
                    startTransition(() => router.refresh())
                  }}
                />
              )}
            </div>
          )}

          {canCreate && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Button
                  size="touch"
                  onClick={() => {
                    setShowForm((prev) => !prev)
                    setTreatmentSaved(false)
                  }}
                >
                  Add treatment
                </Button>
                {treatmentSaved && !showForm && <SavedNote />}
                {isRefreshing && <p className="text-sm text-slate">Updating…</p>}
              </div>
              {showForm && (
                <TreatmentForm
                  customerId={customerId}
                  canAuthorDirectly={canAuthorDirectly}
                  doctors={doctors}
                  onDone={() => {
                    setShowForm(false)
                    setTreatmentSaved(true)
                    startTransition(() => router.refresh())
                  }}
                />
              )}
            </div>
          )}
        </>
      )}

      {canViewSeminarAttendance && (
        <div className="space-y-1">
          <h3 className="text-sm font-medium text-ink">Seminar attendance</h3>
          {seminarAttendance.length === 0 ? (
            <EmptyState icon={GraduationCap} title="No seminar attendance recorded" />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-mist bg-surface shadow-[var(--shadow-card)]">
              <DataTable>
                <DataTableHead>
                    <DataTableHeadCell>Date</DataTableHeadCell>
                    <DataTableHeadCell>Seminar</DataTableHeadCell>
                    <DataTableHeadCell>Method</DataTableHeadCell>
                </DataTableHead>
                <DataTableBody>
                  {seminarAttendance.map((row) => (
                    <DataTableRow key={row.id}>
                      <DataTableCell>{new Date(row.seminarScheduledAt).toLocaleDateString()}</DataTableCell>
                      <DataTableCell>{row.seminarTitle}</DataTableCell>
                      <DataTableCell>{row.method}</DataTableCell>
                    </DataTableRow>
                  ))}
                </DataTableBody>
              </DataTable>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
