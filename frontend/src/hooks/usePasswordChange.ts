/** usePasswordChange(): the change-password draft, its checks and the save. */
import { useState } from 'react'
import type { PasswordDraft } from '../components/auth/ChangePasswordForm'
import type { SignedInAccount } from '../services/contracts'
import { errorMessage } from '../services/errors'
import { changePassword } from '../services/http/account'
import { useContent } from './useContent'
import { useIsMounted } from './useIsMounted'

const empty: PasswordDraft = { currentPassword: '', newPassword: '', confirmPassword: '' }

export function usePasswordChange(onSaved: (account: SignedInAccount) => void) {
  const content = useContent('changePasswordForm')
  const isMounted = useIsMounted()
  const [values, setValues] = useState(empty)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  function reset() {
    setValues(empty)
    setMessage('')
  }
  async function onSubmit() {
    if (saving) return
    if (values.newPassword !== values.confirmPassword) return setMessage(content.mismatch)
    if (values.newPassword === values.currentPassword) return setMessage(content.unchanged)
    setSaving(true)
    setMessage('')
    try {
      const account = await changePassword(values.currentPassword, values.newPassword)
      if (!isMounted()) return
      reset()
      onSaved(account)
    } catch (error) {
      if (isMounted()) setMessage(errorMessage(error))
    } finally {
      if (isMounted()) setSaving(false)
    }
  }
  function onChange(field: keyof PasswordDraft, value: string) {
    setValues((draft) => ({ ...draft, [field]: value }))
    setMessage('')
  }
  return { reset, form: { values, message, saving, onChange, onSubmit: () => void onSubmit() } }
}
