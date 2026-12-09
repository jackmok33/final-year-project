/** Display copy and accessibility labels for AssessmentPage. */
import { workspaceLabels } from '../../domain/workspace.content'
import { textValue, type ContentValue } from '../../formatText'
import { batchListContent } from '../../components/batches/BatchList.content'

export const assessmentPageContent = {
  processingMessage: (status: ContentValue) =>
    `Evaluation ${textValue(status)}. This run will finish even if you refresh.`,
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
