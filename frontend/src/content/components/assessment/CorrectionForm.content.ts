/** Display copy and accessibility labels for the CorrectionForm component. */
import { domainLabelsContent } from '../../domain/types.content'

export const correctionFormContent = {
  correctionNotice:
    'The section you correct is assessed again, then the overall score and summary are updated. Earlier results are kept.',
  section: 'Section',
  sectionNames: domainLabelsContent.sectionNames,
  original: 'What the AI read',
  notListed: 'Not listed: add a missing fact',
  correctedFact: 'Corrected fact',
  correctedFactHelp:
    'Write the whole fact as the document shows it, such as a grade with its % sign, a university or an award.',
  sourceDocument: 'Source document',
  sourcePage: 'Source page',
  reasonForCorrection: 'Reason for correction',
  saveReEvaluate: 'Save & re-evaluate',
  cancel: 'Cancel',
} as const
