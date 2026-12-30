/** Display copy and accessibility labels for AssessmentPage. */
import { workspaceLabels } from '../../domain/workspace.content'
import type { Workflow } from '../../../domain/types'
import { batchListContent } from '../../components/batches/BatchList.content'

export const assessmentPageContent = {
  processingMessage: (status?: Workflow) =>
    status === 'queued'
      ? 'Waiting for AI assessment. Applicants are assessed one at a time, and this one starts by itself when its turn comes.'
      : 'AI assessment in progress. It will finish even if you leave this page.',
  readyForReview: 'Ready for review',
  requestEvaluation: 'Request evaluation',
  reEvaluate: 'Re-run AI evaluation',
  showLatest: 'Return to latest assessment',
  historicRunNotice:
    'Viewing a previous assessment. Return to the latest assessment to record a decision or correct a fact.',
  programme: 'Programme',
  applicationUnavailable:
    'This application is unavailable in the selected programme, intake or batch.',
  batchName: batchListContent.batchName,
  applicantHeading: (index: number, name: string, studentId: string) =>
    name === studentId ? `${index} - ${name}` : `${index} - ${name} - ${studentId}`,
  reviewTabs: workspaceLabels.reviewTabs,
  aiRecommendation: 'AI recommendation',
  reviewFlags: 'Review flag',
  noFlags: workspaceLabels.noFlags,
  scoreBreakdown: 'Score breakdown',
  noEvidence: workspaceLabels.noEvidence,
  documents: 'View documents',
  decision: 'Decision',
} as const
