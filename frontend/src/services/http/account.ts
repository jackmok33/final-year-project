/** Sign in and out, restore a session, change a password and request an account. */
import type { SignedInAccount } from '../contracts'
import { SignInRequiredError, backendRequest, jsonRequest, publicRequest } from './backendSession'

async function account(response: Response): Promise<SignedInAccount> {
  const value = (await response.json()) as Partial<SignedInAccount> | null
  if (
    !value ||
    typeof value.id !== 'string' ||
    !Array.isArray(value.roles) ||
    typeof value.mustChangePassword !== 'boolean'
  )
    throw new Error('The backend returned an invalid account.')
  return { id: value.id, roles: value.roles, mustChangePassword: value.mustChangePassword }
}

export async function signInAccount(email: string, password: string) {
  return account(
    await publicRequest('/auth/sign-in', jsonRequest('POST', { email: email.trim(), password })),
  )
}

/** Continue an earlier sign-in after a reload or in a new tab. */
export async function restoreAccount() {
  try {
    return await account(await publicRequest('/auth/session'))
  } catch (error) {
    if (error instanceof SignInRequiredError) return undefined
    throw error
  }
}

export async function signOutAccount() {
  await publicRequest('/auth/sign-out', { method: 'POST' })
}

export async function changePassword(currentPassword: string, newPassword: string) {
  return account(
    await backendRequest('/auth/password', jsonRequest('POST', { currentPassword, newPassword })),
  )
}

export async function requestAccount(name: string, email: string, password: string) {
  await publicRequest(
    '/auth/registrations',
    jsonRequest('POST', { name: name.trim(), email: email.trim(), password }),
  )
}
