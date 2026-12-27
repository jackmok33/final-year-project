/** Display copy and accessibility labels for the NewApplicationForm component. */
import { textValue, type ContentValue } from '../../formatText'

export const newApplicationFormContent = {
  intakeYear: 'Intake year',
  applicationDetails: 'Application details',
  candidateReference: 'Candidate reference',
  candidateHint: 'Enter the applicant’s student ID or application reference.',
  assignedProgramme: 'Course',
  applicationDocuments: 'Application documents',
  pageTotal: (total: ContentValue) => `${textValue(total)} / 100 pages per application`,
  pageLimitError: 'The combined documents exceed 100 pages. Remove or replace a document.',
  saving: 'Saving…',
  createApplication: 'Create application',
} as const
