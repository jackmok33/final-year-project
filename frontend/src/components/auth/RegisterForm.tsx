/** Controlled account-request form; RegisterPage owns the draft and submission. */
import { Box, Button, InputLabel, Link, Stack, TextField, Typography } from '@mui/material'
import { useId } from 'react'
import { useContent } from '../../hooks/useContent'
import { ErrorNotice } from '../shared/common'

export interface RegistrationDraft {
  name: string
  email: string
  password: string
  confirmPassword: string
}

const fields = [
  { key: 'name', type: 'text', autoComplete: 'name', maxLength: 100 },
  { key: 'email', type: 'email', autoComplete: 'username', maxLength: 320 },
  { key: 'password', type: 'password', autoComplete: 'new-password', maxLength: 500 },
  { key: 'confirmPassword', type: 'password', autoComplete: 'new-password', maxLength: 500 },
] as const

export function RegisterForm({
  values,
  error,
  saving,
  onChange,
  onSubmit,
  onSignIn,
}: {
  values: RegistrationDraft
  error: unknown
  saving: boolean
  onChange: (field: keyof RegistrationDraft, value: string) => void
  onSubmit: () => void
  onSignIn: () => void
}) {
  const content = useContent('registerForm')
  const id = useId()
  return (
    <Stack spacing={3}>
      <Stack spacing={1}>
        <Stack
          direction="row"
          sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 2 }}
        >
          <Typography variant="h3" component="h2">
            {content.title}
          </Typography>
          <Link component="button" type="button" onClick={onSignIn} underline="none">
            {content.haveAccount}
          </Link>
        </Stack>
        <Typography color="text.secondary">{content.description}</Typography>
      </Stack>
      <Box
        component="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!saving) onSubmit()
        }}
      >
        <Stack spacing={2.5}>
          {fields.map(({ key, type, autoComplete, maxLength }) => (
            <Stack key={key} spacing={1}>
              <InputLabel htmlFor={`${id}-${key}`}>{content[key]}</InputLabel>
              <TextField
                id={`${id}-${key}`}
                type={type}
                required
                disabled={saving}
                autoComplete={autoComplete}
                value={values[key]}
                helperText={key === 'password' ? content.hint : undefined}
                onChange={(event) => onChange(key, event.target.value)}
                slotProps={{ htmlInput: { maxLength } }}
              />
            </Stack>
          ))}
          <ErrorNotice error={error} />
          <Button variant="contained" type="submit" size="large" fullWidth disabled={saving}>
            {saving ? content.sending : content.submit}
          </Button>
        </Stack>
      </Box>
    </Stack>
  )
}
