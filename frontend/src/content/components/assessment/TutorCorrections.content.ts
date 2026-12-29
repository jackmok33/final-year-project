/** Display copy and accessibility labels for the TutorCorrections component. */
import { domainLabelsContent } from '../../domain/types.content'

export const tutorCorrectionsContent = {
  title: 'Corrected facts',
  sectionNames: domainLabelsContent.sectionNames,
  corrected: (value: string) => `Corrected to: ${value}`,
  original: (value: string | null) =>
    value === null ? 'The AI had not listed this fact.' : `The AI read: ${value}`,
  reason: (value: string) => `Reason: ${value}`,
} as const
