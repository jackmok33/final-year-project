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
  passwordChanged: 'Password changed. Your other devices have been signed out.',
  signOutFailed: 'You are still signed in. Check the connection and log out again.',
} as const
