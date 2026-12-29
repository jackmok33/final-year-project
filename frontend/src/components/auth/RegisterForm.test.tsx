// @vitest-environment jsdom
/** Tests for RegisterForm.tsx. */
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { renderPage } from '../../test/renderPage'
import { RegisterForm } from './RegisterForm'

const values = {
  name: 'New tutor',
  email: 'new@example.test',
  password: 'violet kettle orbit',
  confirmPassword: 'violet kettle orbit',
}
const props = () => ({
  values,
  error: '',
  saving: false,
  onChange: vi.fn(),
  onSubmit: vi.fn(),
  onSignIn: vi.fn(),
})
describe('RegisterForm', () => {
  it('forwards edits, submission and the return to sign-in', async () => {
    const callbacks = props()
    renderPage(<RegisterForm {...callbacks} />)
    for (const [label, field] of [
      ['Full name', 'name'],
      ['Work email', 'email'],
      ['Password', 'password'],
      ['Confirm password', 'confirmPassword'],
    ]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: 'edited' } })
      expect(callbacks.onChange).toHaveBeenLastCalledWith(field, 'edited')
    }
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password')
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(callbacks.onSubmit).toHaveBeenCalledOnce()
    await userEvent.click(screen.getByRole('button', { name: 'Already have an account?' }))
    expect(callbacks.onSignIn).toHaveBeenCalledOnce()
  })
  it('shows a failure and blocks repeated submission while sending', () => {
    const callbacks = { ...props(), saving: true, error: 'Too easy to guess' }
    renderPage(<RegisterForm {...callbacks} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Too easy to guess')
    const button = screen.getByRole('button', { name: 'Sending…' })
    expect(button).toBeDisabled()
    fireEvent.submit(button.closest('form')!)
    expect(callbacks.onSubmit).not.toHaveBeenCalled()
  })
})
