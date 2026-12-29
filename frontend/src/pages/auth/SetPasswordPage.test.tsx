// @vitest-environment jsdom
/** Tests for SetPasswordPage.tsx. */
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { tutor } from '../../test/fixtures'
import { dispatch, resetPageMocks, state } from '../../test/pageMocks'
import { renderPage } from '../../test/renderPage'
import { changePassword, signOutAccount } from '../../services/http/account'
import { SetPasswordPage } from './SetPasswordPage'

vi.mock('../../app/api', async () => (await import('../../test/pageMocks')).apiMocks)
vi.mock('../../app/store', async () => (await import('../../test/pageMocks')).storeMocks)
vi.mock('../../hooks/redux', async () => (await import('../../test/pageMocks')).reduxMocks)
vi.mock('../../services/http/account', () => ({ changePassword: vi.fn(), signOutAccount: vi.fn() }))
beforeEach(() => {
  resetPageMocks()
  state.session.mustChangePassword = true
  vi.mocked(changePassword).mockReset()
  vi.mocked(signOutAccount).mockReset()
})
const show = () => renderPage(<SetPasswordPage />, '/set-password', '/set-password')
const url = () => screen.getByLabelText('Current URL')

describe('required password change', () => {
  it('replaces the temporary password and continues to the workspace', async () => {
    const account = { id: tutor.id, roles: tutor.roles, mustChangePassword: false }
    vi.mocked(changePassword).mockResolvedValue(account)
    show()
    await userEvent.type(screen.getByLabelText(/Current password/), 'temporary')
    await userEvent.type(screen.getByLabelText(/^New password/), 'violet kettle orbit')
    await userEvent.type(screen.getByLabelText(/Confirm new password/), 'violet kettle orbit')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    await waitFor(() => expect(url()).not.toHaveTextContent('/set-password'))
    expect(changePassword).toHaveBeenCalledExactlyOnceWith('temporary', 'violet kettle orbit')
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'session/signIn', payload: account })
  })
  it('can return to sign-in even if the server cannot be reached', async () => {
    vi.mocked(signOutAccount).mockRejectedValue(new Error('offline'))
    show()
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Return to sign-in' }))
    expect(dispatch.mock.calls).toEqual([[{ type: 'session/signOut' }], [{ type: 'api/reset' }]])
  })
  it('is available only while a change is required', () => {
    state.session.mustChangePassword = false
    const view = show()
    expect(url()).not.toHaveTextContent('/set-password')
    view.unmount()
    state.session.userId = null
    show()
    expect(url()).toHaveTextContent('/login')
  })
})
