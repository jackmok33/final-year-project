/** Display copy and accessibility labels for EvidencePage. */
import { textValue, type ContentValue } from '../../formatText'

export const evidencePageContent = {
  applicationUnavailable:
    'This application is unavailable in the selected programme, intake or batch.',
  downloadOriginal: 'Download original',
  invalidCitationMessage:
    'The document, page or run reference is unavailable. This citation has not been verified. Return to the assessment to select a valid source.',
  previousPage: 'Previous page',
  pagePosition: (page: ContentValue, pages: ContentValue) =>
    `Page ${textValue(page)} of ${textValue(pages)}`,
  nextPage: 'Next page',
} as const
