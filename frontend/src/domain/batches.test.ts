/** Tests for batches.ts. */
import { describe, expect, it } from 'vitest'
import { applicationListItem, programme, run } from '../test/fixtures'
import { batchApplications, batchSummaries } from './batches'
import type { NumberedBatch } from './types'

const batch: NumberedBatch = {
  sequence: 1,
  id: 'batch-one',
  programmeId: programme.id,
  intakeYear: programme.year,
  uploadedAt: '2026-10-23T10:00:00Z',
  filename: '',
  source: 'existing',
}
describe('batches', () => {
  it('excludes other courses and counts only current classified decisions', () => {
    const decided = {
      ...applicationListItem,
      batchId: batch.id,
      decisions: [
        {
          id: 'decision',
          outcome: 'Conditional' as const,
          runId: run.id,
          recommendation: run.recommendation,
          reason: '',
          actor: 'tutor-a',
          at: run.finishAt,
        },
      ],
    }
    const other = { ...decided, id: 'other', programmeId: 'other-course' }
    expect(batchApplications(batch, [decided, other])).toEqual([decided])
    const pending = { ...applicationListItem, id: 'pending', batchId: batch.id }
    expect(batchSummaries([batch], [decided, pending, other])).toEqual([
      {
        ...batch,
        applicantCount: 2,
        progress: { assessed: 2, queued: 0, processing: 0, failed: 0 },
        conditionalCount: 1,
        unconditionalCount: 0,
        rejectCount: 0,
        pendingReviewCount: 1,
      },
    ])
  })
})
