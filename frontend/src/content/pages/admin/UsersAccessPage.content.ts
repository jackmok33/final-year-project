/** Display copy and accessibility labels for UsersAccessPage. */
import { userFormContent } from '../../components/admin/UserForm.content'
import { workspaceLabels } from '../../domain/workspace.content'

export const usersAccessPageContent = {
  usersAccess: 'Users',
  administration: workspaceLabels.administration,
  subtitle: 'Approve new accounts and manage roles, status and passwords.',
  newAccount: 'New account',
  createAccount: userFormContent.createAccount,
  editAccount: 'Edit account',
  closeAccount: 'Close account form',
  accountSaved: 'Account saved.',
  approved: (name: string) => `${name} can now sign in.`,
  rejected: (name: string) => `${name}'s request was deleted.`,
  deactivated: (name: string) => `${name} was signed out and can no longer sign in.`,
  reactivated: (name: string) => `${name} can sign in again.`,
  rejectTitle: (name: string) => `Reject ${name}?`,
  rejectDescription: 'This deletes the request. They can send a new one.',
  deactivateTitle: (name: string) => `Deactivate ${name}?`,
  deactivateDescription:
    'They are signed out immediately and cannot sign in. Their programmes and applicant records are kept, and you can reactivate the account later.',
  passwordTitle: (name: string) => `Issue a temporary password for ${name}?`,
  passwordDescription: 'Their current password stops working and they are signed out.',
} as const
