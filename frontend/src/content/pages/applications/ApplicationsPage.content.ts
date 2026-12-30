/** Display copy and accessibility labels for ApplicationsPage. */
import type { AssessmentProgress } from '../../../domain/types'
import { workspaceLabels } from '../../domain/workspace.content'
import { batchListContent } from '../../components/batches/BatchList.content'
import { applicationTableContent } from '../../components/applications/ApplicationTable.content'

export const applicationsPageContent = {
  readinessLabels: applicationTableContent.readinessLabels,
  batchName: batchListContent.batchName,
  batchUnavailable: 'This upload batch is unavailable or you do not have access.',
  programmes: workspaceLabels.programmes,
  applicants: workspaceLabels.applicants,
  scopeUnavailable: 'This URL does not match the application workspace.',
  noWorkspaceMessage: 'Choose a course from All courses to review applications.',
  batchHint: 'Applications within this batch',
  assessing: ({ assessed, processing, queued, failed }: AssessmentProgress, total: number) =>
    [
      `AI assessment: ${assessed} of ${total} done`,
      `${processing} processing`,
      `${queued} queued`,
      ...(failed ? [`${failed} failed`] : []),
    ].join(', ') + '.',
  noMatches: 'No applicants match your filters.',
  pagination: workspaceLabels.pagination,
  deleteTitle: 'Delete applicant?',
  deleteDescription:
    'This permanently removes the application, its original documents and its assessment history.',
} as const
