/** Display copy and accessibility labels for the SectionAssessments component. */
import { domainLabelsContent } from '../../domain/types.content'

export const sectionAssessmentsContent = {
  title: 'Section scores',
  description: 'Open a section to read why it received its score.',
  sectionNames: domainLabelsContent.sectionNames,
  notAssessed: 'This section was not assessed in this run.',
  sectionScore: (score: number | null) =>
    score === null ? 'Score unavailable' : `Score: ${score}/100`,
} as const
