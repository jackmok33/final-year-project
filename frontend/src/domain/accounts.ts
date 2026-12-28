/** Which accounts an administrator can change. The server applies the same rules. */
import type { User } from './types'

/** Only the central administrator manages administrator accounts. */
export function canManageAccount(actor: User | undefined, account: User): boolean {
  if (!actor?.roles.includes('admin')) return false
  return Boolean(actor.centralAdmin) || !account.roles.includes('admin')
}

/** Nobody can deactivate the central administrator, including that administrator. */
export function canChangeStatus(actor: User | undefined, account: User): boolean {
  return canManageAccount(actor, account) && !account.centralAdmin
}

/** People change their own password themselves. */
export function canIssuePassword(actor: User | undefined, account: User): boolean {
  return canChangeStatus(actor, account) && actor?.id !== account.id
}
