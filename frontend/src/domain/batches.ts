/** Counts the applicants, AI progress and tutor decisions in each batch. */
import type { ApplicationListItem, BatchSummary, NumberedBatch } from './types'
import { assessmentProgress, summarizeApplications } from './applicationSummary'

export function batchApplications<T extends Pick<ApplicationListItem, 'batchId' | 'programmeId'>>(
  batch: Pick<NumberedBatch, 'id' | 'programmeId'>,
  applications: T[],
): T[] {
  return applications.filter((a) => a.batchId === batch.id && a.programmeId === batch.programmeId)
}

export function batchSummaries(
  batches: NumberedBatch[],
  applications: ApplicationListItem[],
): BatchSummary[] {
  return batches.map((batch) => {
    const members = batchApplications(batch, applications)
    const summary = summarizeApplications(members)
    return {
      ...batch,
      applicantCount: summary.total,
      progress: assessmentProgress(members),
      conditionalCount: summary.conditional,
      unconditionalCount: summary.unconditional,
      rejectCount: summary.reject,
      pendingReviewCount: summary.pending,
    }
  })
}
