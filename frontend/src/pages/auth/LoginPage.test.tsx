// @vitest-environment jsdom
/** Tests for LoginPage.tsx. */
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { administrator, tutor } from '../../test/fixtures'
import { apiMocks, dispatch, resetPageMocks } from '../../test/pageMocks'
import { renderPage } from '../../test/renderPage'
import { signInAccount } from '../../services/http/account'
import { LoginPage } from './LoginPage'
vi.mock('../../app/api', async () => (await import('../../test/pageMocks')).apiMocks)
vi.mock('../../app/store', async () => (await import('../../test/pageMocks')).storeMocks)
vi.mock('../../hooks/redux', async () => (await import('../../test/pageMocks')).reduxMocks)
vi.mock('../../services/http/account', () => ({ signInAccount: vi.fn() }))
beforeEach(() => {
  resetPageMocks()
  vi.mocked(signInAccount).mockReset()
})
const PASSWORD = 'violet kettle orbit'
async function submit() {
  await userEvent.type(screen.getByRole('textbox', { name: 'Email' }), tutor.email)
  await userEvent.type(screen.getByLabelText('Password', { exact: true }), PASSWORD)
  await userEvent.click(screen.getByRole('button', { name: 'Sign In' }))
}
describe('server account sign-in', () => {
  it.each([
    [tutor, '/programmes'],
    [administrator, '/admin/users'],
  ] as const)('opens the correct workspace for %j', async ({ id, roles }, destination) => {
    const account = { id, roles, mustChangePassword: false }
    vi.mocked(signInAccount).mockResolvedValue(account)
    renderPage(<LoginPage />, '/login', '/login')
    await submit()
    await waitFor(() => expect(screen.getByLabelText('Current URL')).toHaveTextContent(destination))
    expect(signInAccount).toHaveBeenCalledExactlyOnceWith(tutor.email, PASSWORD)
    expect(dispatch.mock.calls).toEqual([
      [{ type: 'api/reset' }],
      [{ type: 'session/signIn', payload: account }],
    ])
    expect(apiMocks.useAccountsQuery).not.toHaveBeenCalled()
  })
  it('shows server access failures and allows retry', async () => {
    vi.mocked(signInAccount).mockRejectedValue(new Error('Access denied'))
    renderPage(<LoginPage />)
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Access denied')
    expect(dispatch).not.toHaveBeenCalled()
    await userEvent.type(screen.getByRole('textbox', { name: 'Email' }), 'x')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
  it('waits for authentication and ignores a late result after navigation', async () => {
    let resolve!: (value: Awaited<ReturnType<typeof signInAccount>>) => void
    vi.mocked(signInAccount).mockReturnValue(
      new Promise((r) => {
        resolve = r
      }),
    )
    const view = renderPage(<LoginPage />)
    await submit()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    view.unmount()
    resolve({ id: tutor.id, roles: tutor.roles, mustChangePassword: false })
    await Promise.resolve()
    expect(dispatch).not.toHaveBeenCalled()
  })
  it('explains how to reset a password and opens the account request screen', async () => {
    renderPage(<LoginPage />, '/login', '/login')
    const trigger = screen.getByRole('button', { name: 'Forgot password?' })
    await userEvent.click(trigger)
    expect(screen.getByRole('dialog', { name: 'Reset your password' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Close help' }))
    await waitFor(() => expect(trigger).toHaveFocus())
    await userEvent.click(await screen.findByRole('button', { name: 'Request an account' }))
    expect(screen.getByLabelText('Current URL')).toHaveTextContent('/register')
  })
})
