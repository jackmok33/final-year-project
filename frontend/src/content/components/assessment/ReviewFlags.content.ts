/** Display copy and accessibility labels for the ReviewFlags component. */
import { workspaceLabels } from '../../domain/workspace.content'
export const reviewFlagsContent = {
  noFlags: workspaceLabels.noFlags,
  updateDetail: 'Update detail',
  correctFact: 'Correct a fact',
  correctFactHint:
    'If the AI misread a grade, school, award or any other fact, correct it and that section is scored again.',
  academicMismatch: 'Academic detail mismatch',
  reviewConcern: 'Evidence needs review',
} as const
