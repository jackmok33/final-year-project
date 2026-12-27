/** Display copy and accessibility labels for the WorkspaceNavigation component. */
import { workspaceHeaderContent } from './WorkspaceHeader.content'

export const workspaceNavigationContent = {
  workspace: 'Workspace',
  programme: 'Programme',
  openModule: (name: string) => `Open course ${name}`,
  administration: 'Administration',
  websiteAdministrator: workspaceHeaderContent.websiteAdministrator,
  admissionsTutor: workspaceHeaderContent.admissionsTutor,
  workspaceNavigation: 'Workspace navigation',
} as const
