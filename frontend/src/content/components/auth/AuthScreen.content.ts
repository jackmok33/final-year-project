/** Display copy and accessibility labels for the AuthScreen component. */
import { brandingContent } from '../../branding.content'

export const authScreenContent = {
  copyright: brandingContent.copyright,
  terms: 'Terms and Conditions',
  about: 'About Us',
  aboutDescription: `${brandingContent.workspaceName} helps tutors review postgraduate applications. It brings together each applicant’s documents, scores and recommendation, and tutors make every final decision.`,
  termsDescription:
    'Access is limited to authorised staff. Treat applicant records as confidential and use them only for admissions review. Do not share your password.',
} as const
