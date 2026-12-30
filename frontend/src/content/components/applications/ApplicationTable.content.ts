/** Display copy and accessibility labels for the ApplicationTable component. */
import { domainLabelsContent } from '../../domain/types.content'
import { workspaceLabels } from '../../domain/workspace.content'
export const applicationTableContent = {
  readinessLabels: domainLabelsContent.readinessLabels,
  statusLabels: domainLabelsContent.applicantStatusLabels,
  applicants: workspaceLabels.applicants,
  id: 'Id',
  name: 'Name',
  studentId: 'Student ID',
  documents: 'Documents',
  university: 'University',
  score: 'Score',
  ai: workspaceLabels.ai,
  status: 'Status',
  actions: 'Actions',
  openApplicant: (name: string) => `View ${name}`,
  notAvailable: workspaceLabels.notAvailable,
  deleteApplicant: (name: string) => `Delete ${name}`,
} as const
