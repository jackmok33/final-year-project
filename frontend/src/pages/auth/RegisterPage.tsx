/** Account-request screen: a visitor asks for access and an administrator decides. */
import { Alert, Button, Stack, Typography } from '@mui/material'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AuthScreen } from '../../components/auth/AuthScreen'
import { RegisterForm, type RegistrationDraft } from '../../components/auth/RegisterForm'
import { useContent } from '../../hooks/useContent'
import { useIsMounted } from '../../hooks/useIsMounted'
import { errorMessage } from '../../services/errors'
import { requestAccount } from '../../services/http/account'

const empty: RegistrationDraft = { name: '', email: '', password: '', confirmPassword: '' }

export function RegisterPage() {
  const content = useContent('registerPage')
  const form = useContent('registerForm')
  const navigate = useNavigate()
  const isMounted = useIsMounted()
  const [values, setValues] = useState(empty)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [received, setReceived] = useState(false)
  async function submit() {
    if (values.password !== values.confirmPassword) return setError(form.mismatch)
    setSaving(true)
    setError('')
    try {
      await requestAccount(values.name, values.email, values.password)
      if (!isMounted()) return
      setValues(empty)
      setReceived(true)
    } catch (failure) {
      if (isMounted()) setError(errorMessage(failure))
    } finally {
      if (isMounted()) setSaving(false)
    }
  }
  return (
    <AuthScreen>
      {received ? (
        <Stack spacing={3}>
          <Typography variant="h3" component="h2">
            {content.receivedTitle}
          </Typography>
          <Alert severity="success">{content.received}</Alert>
          <Typography color="text.secondary">{content.alreadyRegistered}</Typography>
          <Button variant="contained" size="large" onClick={() => navigate('/login')}>
            {content.backToSignIn}
          </Button>
        </Stack>
      ) : (
        <RegisterForm
          values={values}
          error={error}
          saving={saving}
          onChange={(field, value) => {
            setValues((draft) => ({ ...draft, [field]: value }))
            setError('')
          }}
          onSubmit={() => void submit()}
          onSignIn={() => navigate('/login')}
        />
      )}
    </AuthScreen>
  )
}
