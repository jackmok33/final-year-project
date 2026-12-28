// @vitest-environment jsdom
/** Tests for RegisterPage.tsx. */
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { renderPage } from '../../test/renderPage'
import { requestAccount } from '../../services/http/account'
import { RegisterPage } from './RegisterPage'

vi.mock('../../services/http/account', () => ({ requestAccount: vi.fn() }))
beforeEach(() => {
  vi.mocked(requestAccount).mockReset().mockResolvedValue(undefined)
})
const PASSWORD = 'violet kettle orbit'
async function submit(confirm = PASSWORD) {
  await userEvent.type(screen.getByLabelText('Full name'), 'New tutor')
  await userEvent.type(screen.getByLabelText('Work email'), 'new@example.test')
  await userEvent.type(screen.getByLabelText('Password'), PASSWORD)
  await userEvent.type(screen.getByLabelText('Confirm password'), confirm)
  await userEvent.click(screen.getByRole('button', { name: 'Send request' }))
}
describe('account request', () => {
  it('sends the request and explains that an administrator decides', async () => {
    renderPage(<RegisterPage />, '/register', '/register')
    await submit()
    expect(requestAccount).toHaveBeenCalledExactlyOnceWith(
      'New tutor',
      'new@example.test',
      PASSWORD,
    )
    expect(await screen.findByRole('heading', { name: 'Request received' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('An administrator will check your request')
    await userEvent.click(screen.getByRole('button', { name: 'Back to sign-in' }))
    expect(screen.getByLabelText('Current URL')).toHaveTextContent('/login')
  })
  it('checks matching passwords and keeps the draft after a refusal', async () => {
    renderPage(<RegisterPage />, '/register', '/register')
    await submit('something else')
    expect(screen.getByRole('alert')).toHaveTextContent('Passwords must match.')
    expect(requestAccount).not.toHaveBeenCalled()
    await userEvent.clear(screen.getByLabelText('Confirm password'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Confirm password'), PASSWORD)
    vi.mocked(requestAccount).mockRejectedValue(new Error('Too easy to guess'))
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Too easy to guess')
    expect(screen.getByLabelText('Work email')).toHaveValue('new@example.test')
    await userEvent.click(screen.getByRole('button', { name: 'Already have an account?' }))
    expect(screen.getByLabelText('Current URL')).toHaveTextContent('/login')
  })
})
