/** Counts the applicants and tutor decisions in each batch. */
import type { ApplicationListItem, BatchSummary, NumberedBatch } from './types'
import { summarizeApplications } from './applicationSummary'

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
    const summary = summarizeApplications(batchApplications(batch, applications))
    return {
      ...batch,
      applicantCount: summary.total,
      conditionalCount: summary.conditional,
      unconditionalCount: summary.unconditional,
      rejectCount: summary.reject,
      pendingReviewCount: summary.pending,
    }
  })
}
