/** Gives sample courses an owner and sample applicants a batch, as saved records have. */
import type { Dataset } from '../../domain/types'
import { applicationIntakeYear } from '../../domain/intakes'

/** Preserve records while retiring legacy shared assignments in favour of one owner. */
export function assignCourseOwners(data: Dataset) {
  for (const programme of data.programmes) {
    if (programme.createdBy !== undefined) continue
    const creation = data.audit.find(
      (event) => event.action === 'Create programme workspace' && event.target === programme.id,
    )
    const creator = data.users.find((u) => u.id === creation?.actor)
    const assigned = data.users.filter(
      (u) => u.roles.includes('tutor') && u.programmeIds.includes(programme.id),
    )
    const owner = creator ?? assigned.find((u) => u.active) ?? assigned[0]
    if (owner) programme.createdBy = owner.id
  }
  // Keep this field for older backups and consumers, but ownership is authoritative.
  for (const user of data.users)
    user.programmeIds = user.roles.includes('tutor')
      ? data.programmes.filter((p) => p.createdBy === user.id).map((p) => p.id)
      : []
}

/** Group pre-batch records without changing originals, assessment history or record IDs. */
export function assignExistingBatches(data: Dataset) {
  data.batches ??= []
  for (const application of data.applications) {
    if (application.batchId) continue
    const programme = data.programmes.find((p) => p.id === application.programmeId)
    if (!programme) continue
    const year = applicationIntakeYear(application, programme)
    let batch = data.batches.find(
      (b) => b.source === 'existing' && b.programmeId === programme.id && b.intakeYear === year,
    )
    if (!batch) {
      batch = {
        id: crypto.randomUUID(),
        programmeId: programme.id,
        intakeYear: year,
        filename: '',
        uploadedAt: application.submittedAt,
        source: 'existing',
      }
      data.batches.push(batch)
    }
    application.batchId = batch.id
  }
}
