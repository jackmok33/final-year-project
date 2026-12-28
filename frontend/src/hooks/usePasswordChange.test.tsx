// @vitest-environment jsdom
/** Tests for usePasswordChange.ts. */
import '../test/domSetup'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { changePassword } from '../services/http/account'
import { usePasswordChange } from './usePasswordChange'

vi.mock('../services/http/account', () => ({ changePassword: vi.fn() }))
beforeEach(() => {
  vi.mocked(changePassword).mockReset()
})
const account = { id: 'tutor-a', roles: ['tutor' as const], mustChangePassword: false }
function show() {
  const onSaved = vi.fn()
  const { result } = renderHook(() => usePasswordChange(onSaved))
  const fill = (currentPassword: string, newPassword: string, confirmPassword = newPassword) =>
    act(() => {
      for (const [field, value] of Object.entries({
        currentPassword,
        newPassword,
        confirmPassword,
      }))
        result.current.form.onChange(field as 'newPassword', value)
    })
  const submit = () => act(() => result.current.form.onSubmit())
  return { result, onSaved, fill, submit }
}
describe('usePasswordChange', () => {
  it('checks the new password before sending anything', () => {
    const { result, fill, submit } = show()
    fill('old', 'new', 'different')
    submit()
    expect(result.current.form.message).toBe('New passwords must match.')
    fill('same', 'same')
    expect(result.current.form.message).toBe('')
    submit()
    expect(result.current.form.message).toBe('Choose a different new password.')
    expect(changePassword).not.toHaveBeenCalled()
  })
  it('saves once, then clears the draft', async () => {
    let finish!: (value: typeof account) => void
    vi.mocked(changePassword).mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { result, onSaved, fill, submit } = show()
    fill('old', 'new')
    submit()
    submit()
    expect(result.current.form.saving).toBe(true)
    await act(async () => finish(account))
    expect(changePassword).toHaveBeenCalledExactlyOnceWith('old', 'new')
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(account)
    expect(result.current.form.values.newPassword).toBe('')
    expect(result.current.form.saving).toBe(false)
  })
  it('keeps the draft and explains a refused change, and can be reset', async () => {
    vi.mocked(changePassword).mockRejectedValue(new Error('Your current password is incorrect.'))
    const { result, onSaved, fill, submit } = show()
    fill('wrong', 'new')
    submit()
    await waitFor(() => expect(result.current.form.message).toMatch('incorrect'))
    expect(onSaved).not.toHaveBeenCalled()
    expect(result.current.form.values.currentPassword).toBe('wrong')
    act(() => result.current.reset())
    expect(result.current.form).toMatchObject({ message: '', values: { currentPassword: '' } })
  })
})
