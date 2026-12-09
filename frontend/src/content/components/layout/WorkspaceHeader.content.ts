/** Display copy and accessibility labels for the WorkspaceHeader component. */
export const workspaceHeaderContent = {
  openNavigation: 'Open navigation',
  accountMenu: 'Account menu',
  changePassword: 'Change password',
  switchToWorkspace: (role: string) => `Switch to ${role} workspace`,
  websiteAdministrator: 'Website administrator',
  admissionsTutor: 'Admissions tutor',
  signOut: 'Logout',
  tutorWorkspace: 'tutor',
  adminWorkspace: 'admin',
} as const
