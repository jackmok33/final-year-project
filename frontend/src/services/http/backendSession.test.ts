/** Tests for backendSession.ts. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BackendUnavailableError,
  SignInRequiredError,
  backendApiBase,
  backendRequest,
  currentAccountId,
  jsonRequest,
  publicRequest,
  setCurrentAccountId,
} from './backendSession'
beforeEach(() => {
  setCurrentAccountId(undefined)
  vi.stubEnv('VITE_API_BASE_URL', '')
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
describe('same-origin server transport', () => {
  it.each(['', '/api/v1', '/admissions/api/v1/'])('accepts the path %j', (path) => {
    vi.stubEnv('VITE_API_BASE_URL', path)
    expect(backendApiBase()).toBe(path.replace(/\/$/, '') || '/api/v1')
  })
  it.each([
    'https://api.example/v1',
    'http://127.0.0.1:8000/api/v1',
    '//example/v1',
    '/v1?x=1',
    'v1',
  ])('refuses %s, which would not receive the session cookie', (url) => {
    vi.stubEnv('VITE_API_BASE_URL', url)
    expect(() => backendApiBase()).toThrow('Set VITE_API_BASE_URL to a path')
  })
  it('sends the cookie to this site only and names the account the tab is showing', async () => {
    setCurrentAccountId('u')
    expect(currentAccountId()).toBe('u')
    vi.mocked(fetch).mockResolvedValue(Response.json({}))
    await backendRequest('/me', jsonRequest('POST', { a: 1 }))
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/me',
      expect.objectContaining({
        method: 'POST',
        body: '{"a":1}',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-Account-Id': 'u' },
        signal: expect.any(AbortSignal),
      }),
    )
    await publicRequest('/auth/session')
    expect(vi.mocked(fetch).mock.lastCall![1]!.headers).toEqual({})
  })
  it('requires an account and reports network and HTTP failures', async () => {
    await expect(backendRequest('/me')).rejects.toThrow('Sign in')
    expect(fetch).not.toHaveBeenCalled()
    vi.mocked(fetch).mockRejectedValue(new Error('secret'))
    await expect(publicRequest('/me')).rejects.toBeInstanceOf(BackendUnavailableError)
    vi.mocked(fetch).mockResolvedValue(
      Response.json({ detail: { message: 'Account inactive' } }, { status: 403 }),
    )
    await expect(publicRequest('/me')).rejects.toThrow('Account inactive')
    vi.mocked(fetch).mockResolvedValue(new Response('not json', { status: 503 }))
    await expect(publicRequest('/me')).rejects.toEqual(
      new BackendUnavailableError('The backend rejected the request (HTTP 503).'),
    )
    vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 401 }))
    await expect(publicRequest('/me')).rejects.toEqual(new SignInRequiredError())
  })
})
