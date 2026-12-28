/** Display copy and accessibility labels for the AccountsTable component. */
import type { ContentValue } from '../../formatText'
import type { User } from '../../../domain/types'
import { userFormContent } from './UserForm.content'

export const accountsTableContent = {
  accounts: 'Accounts',
  tableLabel: 'User accounts',
  user: 'User',
  role: 'Role',
  state: 'Status',
  actions: 'Actions',
  empty: 'No accounts found.',
  roleLabel: ({ roles, centralAdmin }: Pick<User, 'roles' | 'centralAdmin'>) =>
    centralAdmin
      ? 'Central administrator'
      : roles.includes('tutor') && roles.includes('admin')
        ? userFormContent.tutorAdministrator
        : roles.includes('admin')
          ? userFormContent.administrator
          : userFormContent.admissionsTutor,
  active: 'Active',
  inactive: 'Inactive',
  edit: 'Edit',
  deactivate: 'Deactivate',
  reactivate: 'Reactivate',
  deactivateLabel: (name: string) => `Deactivate ${name}`,
  reactivateLabel: (name: string) => `Reactivate ${name}`,
  editLabel: (name: ContentValue) => `Edit ${String(name)}`,
} as const
