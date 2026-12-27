/** Display copy and accessibility labels for LoginPage. */
import { brandingContent } from '../../branding.content'

export const loginPageContent = {
  accountsTitle: 'Account access',
  passwordTitle: 'Access your account',
  accountsDescription: 'Contact your administrator to request an account.',
  passwordDescription:
    'Use the password issued for your account. Contact your administrator if you need a new one.',
  invalidAccount: 'No active account matches this email.',
  close: 'Close',
  closeHelp: 'Close help',
  copyright: brandingContent.copyright,
  terms: 'Terms and Conditions',
  about: 'About Us',
  aboutDescription: `${brandingContent.workspaceName} helps tutors review postgraduate applications. It brings together each applicant’s documents, scores and recommendation, and tutors make every final decision.`,
  termsDescription:
    'Access is limited to authorised staff. Treat applicant records as confidential and use them only for admissions review. Do not share your password.',
} as const
