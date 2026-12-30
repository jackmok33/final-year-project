/** Same-origin transport. The browser holds the session cookie; scripts can never read it. */
let current: string | undefined

export function backendApiBase() {
  const base =
    (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ||
    '/api/v1'
  // The session cookie is only sent to the website's own address.
  if (!/^\/(?!\/)[^?#\\]*$/.test(base))
    throw new Error('Set VITE_API_BASE_URL to a path such as /api/v1, or remove it.')
  return base
}

/** The account this tab is showing. It selects nothing on the server; the cookie does that. */
export function currentAccountId() {
  return current
}

export function setCurrentAccountId(userId: string | undefined) {
  current = userId
}

/** The server did not accept the session sent with a request. */
export class SignInRequiredError extends Error {
  constructor(message = 'Your session has ended. Sign in again.') {
    super(message)
  }
}

/** The server is down or busy. The session and anything on screen are still good. */
export class BackendUnavailableError extends Error {}

/** Send one request. Only sign-in and registration call this without an account. */
export async function publicRequest(path: string, init: RequestInit = {}, accountId?: string) {
  const base = backendApiBase()
  let response: Response
  try {
    response = await fetch(base + path, {
      ...init,
      cache: 'no-store',
      credentials: 'same-origin',
      // Another tab may have signed in as someone else. The server then refuses this request.
      headers: { ...init.headers, ...(accountId ? { 'X-Account-Id': accountId } : {}) },
      signal: AbortSignal.timeout(360_000),
    })
  } catch {
    throw new BackendUnavailableError(
      'Cannot reach the application backend. Check the connection and retry.',
    )
  }
  if (response.ok) return response
  const error: unknown = await response.json().catch(() => undefined)
  const detail = error && typeof error === 'object' && 'detail' in error ? error.detail : undefined
  const message =
    detail &&
    typeof detail === 'object' &&
    'message' in detail &&
    typeof detail.message === 'string'
      ? detail.message
      : undefined
  if (response.status === 401) throw new SignInRequiredError(message)
  const text = message ?? `The backend rejected the request (HTTP ${response.status}).`
  throw response.status >= 500 ? new BackendUnavailableError(text) : new Error(text)
}

export async function backendRequest(path: string, init: RequestInit = {}, accountId = current) {
  if (!accountId) throw new Error('Sign in to continue.')
  return publicRequest(path, init, accountId)
}

export function jsonRequest(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }
}
