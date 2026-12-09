/** Display copy and accessibility labels for the EvidenceSummary component. */
import { workspaceLabels } from '../../domain/workspace.content'
export const evidenceSummaryContent = {
  evidence: 'Evidence summary',
  noEvidence: workspaceLabels.noEvidence,
  english: 'English test',
  education: 'Education',
  references: 'References',
  transcript: 'Transcript — selected modules',
  publications: 'Paper publication',
  projects: 'Academic projects',
  work: 'Working experience',
} as const
