import { NextResponse } from 'next/server'
import { getAdminFirestore, getAdminStorage } from '@/lib/firebase/admin'
import { hasEffectiveCapability, isBranchLocked } from '@/lib/auth/permissions'
import { getSessionUser, AuthError } from '@/lib/auth/server-guard'
import { writeAuditLog } from '@/lib/audit/log'
import { ATTACHMENT_CAPABILITIES, isAttachableCollection } from '@/lib/attachments/capabilityMap'
import { sniffMimeType } from '@/lib/attachments/sniffMimeType'
import { sanitizeFileName } from '@/lib/attachments/sanitizeFileName'

const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'application/pdf']
const MAX_SIZE_BYTES = 10 * 1024 * 1024

export async function POST(request: Request) {
  try {
    const user = await getSessionUser()
    if (!user) throw new AuthError('Not signed in', 401)

    const formData = await request.formData()
    const relatedCollection = formData.get('relatedCollection')
    const relatedDocId = formData.get('relatedDocId')
    const file = formData.get('file')

    if (typeof relatedCollection !== 'string' || !isAttachableCollection(relatedCollection)) {
      return NextResponse.json({ error: 'relatedCollection must be one of: labResults, expenses' }, { status: 400 })
    }
    if (typeof relatedDocId !== 'string' || relatedDocId.trim().length === 0) {
      return NextResponse.json({ error: 'relatedDocId is required' }, { status: 400 })
    }
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'file is required' }, { status: 400 })
    }

    const { manage } = ATTACHMENT_CAPABILITIES[relatedCollection]
    if (!hasEffectiveCapability(user, manage)) {
      throw new AuthError('Forbidden', 403)
    }

    if (!ACCEPTED_MIME_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: `Unsupported file type "${file.type}" — only JPEG, PNG, and PDF are accepted` },
        { status: 400 }
      )
    }
    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: `File is ${file.size} bytes, exceeding the ${MAX_SIZE_BYTES} byte (10MB) limit` },
        { status: 400 }
      )
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    const sniffedType = sniffMimeType(buffer)
    if (sniffedType === null || sniffedType !== file.type) {
      return NextResponse.json(
        { error: 'The file\'s actual content does not match its declared type — the file may be corrupted or mislabeled' },
        { status: 400 }
      )
    }

    const db = getAdminFirestore()
    const relatedRef = db.collection(relatedCollection).doc(relatedDocId)
    const relatedSnap = await relatedRef.get()
    if (!relatedSnap.exists) {
      return NextResponse.json({ error: 'relatedDocId does not reference an existing document' }, { status: 400 })
    }
    const branchId = (relatedSnap.data()?.branchId as string | undefined) ?? null

    // H-2: a branch-locked user may only attach to their own branch's records.
    // Mirror the download route's guard (branchId === null means an org-wide
    // related record, attachable by any holder of the manage capability). Return
    // the SAME response as a non-existent related doc so a branch-locked user
    // can't enumerate other branches' documents by the response — the write-side
    // equivalent of the download route's deliberate 404-not-403 choice.
    if (isBranchLocked(user.role) && branchId !== null && branchId !== user.branchId) {
      return NextResponse.json({ error: 'relatedDocId does not reference an existing document' }, { status: 400 })
    }

    // M-5: never build the storage path from raw client input. The path is
    // fully server-generated (fixed prefix + attachmentRef.id) — matching
    // sanitizeFileName's own documented assumption — so a filename containing
    // path separators can't reshape the bucket. The original name is kept only
    // as a sanitised display value (control chars / quotes / separators stripped,
    // capped at 255); fall back to 'file' if nothing legible remains.
    const safeName = sanitizeFileName(file.name) || 'file'
    const attachmentRef = db.collection('attachments').doc()
    const storagePath = `attachments/${relatedCollection}/${relatedDocId}/${attachmentRef.id}`

    try {
      const bucket = getAdminStorage().bucket()
      await bucket.file(storagePath).save(buffer, { contentType: sniffedType })
    } catch {
      return NextResponse.json({ error: 'Could not upload the file — try again' }, { status: 502 })
    }

    await attachmentRef.set({
      relatedCollection,
      relatedDocId,
      storagePath,
      fileName: safeName,
      mimeType: sniffedType,
      sizeBytes: file.size,
      uploadedBy: user.uid,
      branchId,
      createdAt: new Date(),
    })

    await writeAuditLog({
      action: 'attachment_upload',
      actorUid: user.uid,
      actorEmail: user.email,
      targetUid: relatedDocId,
      branchId,
      details: { relatedCollection, fileName: safeName, mimeType: sniffedType, sizeBytes: file.size },
    })

    return NextResponse.json({ id: attachmentRef.id }, { status: 201 })
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
