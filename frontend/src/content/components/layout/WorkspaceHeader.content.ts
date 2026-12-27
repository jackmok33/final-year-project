/** Display copy and accessibility labels for the WorkspaceHeader component. */
import { brandingContent } from '../../branding.content'

export const workspaceHeaderContent = {
  workspaceName: brandingContent.workspaceName,
  openNavigation: 'Open navigation',
  collapseNavigation: 'Collapse sidebar',
  expandNavigation: 'Expand sidebar',
  accountMenu: 'Account menu',
  changePassword: 'Change password',
  switchToWorkspace: (role: string) => `Switch to ${role} workspace`,
  websiteAdministrator: 'Website administrator',
  admissionsTutor: 'Admissions tutor',
  signOut: 'Logout',
  tutorWorkspace: 'tutor',
  adminWorkspace: 'admin',
} as const
