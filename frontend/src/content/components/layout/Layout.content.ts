/** Display copy and accessibility labels for the Layout component. */
import { brandingContent } from '../../branding.content'
import { workspaceNavigationContent } from './WorkspaceNavigation.content'

export const layoutContent = {
  dashboard: 'Dashboard',
  copyright: brandingContent.copyright,
  footerNote: 'Tutors make every final decision.',
  usersAccess: 'Users',
  serviceHealth: 'Service health',
  skipToMainContent: 'Skip to main content',
  workspaceNavigation: workspaceNavigationContent.workspaceNavigation,
  changePassword: 'Change password',
  closePassword: 'Close change password',
  passwordMismatch: 'New passwords must match.',
  passwordUnchanged: 'Choose a different new password.',
  passwordUnavailable: 'Your password was not changed. Contact your administrator for a new one.',
} as const
