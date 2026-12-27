/** Display copy and accessibility labels for UploadBatchesPage. */
import { workspaceLabels } from '../../domain/workspace.content'
import { domainLabelsContent } from '../../domain/types.content'
export const uploadBatchesPageContent = {
  readinessLabels: domainLabelsContent.readinessLabels,
  programmes: workspaceLabels.programmes,
  scopeUnavailable: 'This programme or intake is unavailable or you do not have access.',
  criteria: 'Admission criteria',
  overview: 'Intake overview',
  noWorkspace: 'Choose a course and intake before uploading a batch.',
  application: 'Application',
  candidate: 'Candidate',
  programme: 'Course',
  state: 'State',
  overallScore: 'Overall score',
  recommendation: 'Recommendation',
  tutorDecision: 'Tutor decision',
  criteriaVersion: 'Criteria version',
  intakeYear: 'Intake year',
  exportFilename: 'course-results.csv',
  analyticsUnavailable: 'The charts could not be loaded. Reload the page to try again.',
  importError: 'The ZIP could not be imported. No applicants were added.',
  totalHint: 'Applications for this intake',
  tabs: 'Programme workspace',
  export: 'Export results as CSV',
  batches: workspaceLabels.batches,
  analytics: 'Analytics',
} as const
