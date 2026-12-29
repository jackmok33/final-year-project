/** Server responses for one tutor with one course and one applicant. */
import { application, applicationListItem, documents, programme, rubric, tutor } from './fixtures'

export function applicationResponse() {
  return structuredClone({
    application: { ...application, intakeYear: programme.year, batchId: null as string | null },
    documents,
    rubrics: [rubric],
  })
}

/** Each path the website reads, relative to the API. */
export function serverResponses(): Record<string, unknown> {
  const { runs, decisions, ...row } = applicationListItem
  return structuredClone({
    '/me': { ...tutor, pending: false, centralAdmin: false, createdAt: rubric.createdAt },
    '/programmes': [{ ...programme, intakeYears: [programme.year] }],
    [`/programmes/${programme.id}/criteria`]: { rubrics: [rubric], activeId: rubric.id },
    [`/programmes/${programme.id}/applications`]: [
      { ...row, intakeYear: programme.year, batchId: 'batch-1', runs, decisions },
    ],
    [`/programmes/${programme.id}/batches`]: [
      batchResponse,
      { ...batchResponse, id: 'other-year', intakeYear: '2024 / 25' },
    ],
    '/batches/batch-1': batchResponse,
    [`/applications/${application.id}`]: applicationResponse(),
    '/service-status': {
      model: 'available',
      worker: 'idle',
      queue: { waiting: 0, running: 0, oldestWaitingSince: null },
    },
  })
}

export const batchResponse = {
  id: 'batch-1',
  programmeId: programme.id,
  intakeYear: programme.year,
  filename: 'sample.zip',
  source: 'zip',
  uploadedAt: application.submittedAt,
  sequence: 1,
}
