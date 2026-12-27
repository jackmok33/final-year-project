/** Display copy and accessibility labels for the ApplicationSummaryCards component. */
import { workspaceLabels } from '../../domain/workspace.content'

export const applicationSummaryCardsContent = {
  total: workspaceLabels.total,
  offers: workspaceLabels.offers,
  offersHint: workspaceLabels.offersHint,
  rejected: 'Rejected',
  rejectedHint: 'Rejections decided by tutor',
  pending: workspaceLabels.pending,
  pendingHint: workspaceLabels.pendingHint,
} as const
