/** Tests for account.ts. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  changePassword,
  requestAccount,
  restoreAccount,
  signInAccount,
  signOutAccount,
} from './account'
import { setCurrentAccountId } from './backendSession'

const account = { id: 'tutor-a', roles: ['tutor'], mustChangePassword: false }
const body = () => JSON.parse(String(vi.mocked(fetch).mock.lastCall![1]!.body))
beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', '')
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ ...account, email: 'not kept' })),
  )
})
afterEach(() => {
  setCurrentAccountId(undefined)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
describe('account requests', () => {
  it('signs in with a trimmed email and an unchanged password', async () => {
    expect(await signInAccount(' a@example.test ', ' spaces kept ')).toEqual(account)
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/sign-in', expect.anything())
    expect(body()).toEqual({ email: 'a@example.test', password: ' spaces kept ' })
  })
  it('shows the server explanation for a refused sign-in', async () => {
    vi.mocked(fetch).mockResolvedValue(
      Response.json(
        { detail: { message: 'The email or password is incorrect.' } },
        { status: 401 },
      ),
    )
    await expect(signInAccount('a@example.test', 'x')).rejects.toThrow('password is incorrect')
  })
  it('restores a session, and treats only a missing session as signed out', async () => {
    expect(await restoreAccount()).toEqual(account)
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 401 }))
    expect(await restoreAccount()).toBeUndefined()
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 503 }))
    await expect(restoreAccount()).rejects.toThrow('503')
  })
  it.each([null, {}, { id: 1 }, { id: 'a', roles: ['tutor'] }])(
    'rejects an invalid account %j',
    async (value) => {
      vi.mocked(fetch).mockResolvedValue(Response.json(value))
      await expect(restoreAccount()).rejects.toThrow('invalid account')
    },
  )
  it('signs out, changes a password and requests an account', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 204 }))
    await signOutAccount()
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/v1/auth/sign-out',
      expect.objectContaining({ method: 'POST' }),
    )
    await expect(changePassword('old', 'new')).rejects.toThrow('Sign in')
    setCurrentAccountId('tutor-a')
    expect(await changePassword('old', 'new')).toEqual(account)
    expect(body()).toEqual({ currentPassword: 'old', newPassword: 'new' })
    await requestAccount(' New person ', ' new@example.test ', 'secret words')
    expect(body()).toEqual({
      name: 'New person',
      email: 'new@example.test',
      password: 'secret words',
    })
  })
})
