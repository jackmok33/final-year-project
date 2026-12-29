/** Counts applications by tutor decision and by AI progress for cards and batch rows. */
import {
  applicantStatus,
  finalDecision,
  isAssessmentReady,
  latestRun,
  type AssessmentProgress,
  type ReviewedApplication,
} from './types'

export interface ApplicationSummary {
  total: number
  offers: number
  unconditional: number
  conditional: number
  reject: number
  pending: number
}

/** Count current, classified tutor decisions consistently across lists and dashboards. */
export function summarizeApplications(
  applications: readonly ReviewedApplication[],
): ApplicationSummary {
  const counts = { unconditional: 0, conditional: 0, reject: 0 }
  for (const application of applications) {
    switch (finalDecision(application)?.outcome) {
      case 'Unconditional':
        counts.unconditional += 1
        break
      case 'Conditional':
        counts.conditional += 1
        break
      case 'Reject':
        counts.reject += 1
        break
    }
  }
  const offers = counts.unconditional + counts.conditional
  return {
    total: applications.length,
    offers,
    ...counts,
    pending: applications.length - offers - counts.reject,
  }
}

/** Count how many applicants the AI has finished, failed or still has to assess. */
export function assessmentProgress(
  applications: readonly ReviewedApplication[],
): AssessmentProgress {
  const statuses = applications.map(applicantStatus)
  const count = (status: string) => statuses.filter((value) => value === status).length
  return {
    assessed: applications.filter((application) => isAssessmentReady(latestRun(application)))
      .length,
    queued: count('queued'),
    processing: count('processing'),
    failed: count('failed'),
  }
}
