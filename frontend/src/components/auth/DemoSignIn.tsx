// Controlled adaptation of the supplied Mantis AuthLogin form.
import EyeOutlined from '@ant-design/icons/EyeOutlined'
import EyeInvisibleOutlined from '@ant-design/icons/EyeInvisibleOutlined'
import {
  Box,
  Button,
  InputAdornment,
  InputLabel,
  Link,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useId } from 'react'
import IconButton from '../../mantis/components/IconButton'
import { ErrorNotice, Loading } from '../shared/common'
import { useContent } from '../../hooks/useContent'

export function DemoSignIn({
  email,
  password,
  showPassword,
  onEmailChange,
  onPasswordChange,
  onTogglePassword,
  onHelp,
  error,
  isLoading,
  login,
  disabled,
}: {
  email: string
  password: string
  showPassword: boolean
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onTogglePassword: () => void
  onHelp: (kind: 'accounts' | 'password') => void
  error: unknown
  isLoading: boolean
  login: () => void
  disabled: boolean
}) {
  const content = useContent('demoSignIn')
  const id = useId()
  return (
    <Stack spacing={4}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
        <Typography variant="h3" component="h2">
          {content.signIn}
        </Typography>
        <Link component="button" type="button" onClick={() => onHelp('accounts')} underline="none">
          {content.noAccount}
        </Link>
      </Stack>
      <ErrorNotice error={error} />
      {isLoading ? (
        <Loading />
      ) : (
        <Box
          component="form"
          onSubmit={(event) => {
            event.preventDefault()
            login()
          }}
        >
          <Stack spacing={3}>
            <Stack sx={{ gap: 1 }}>
              <InputLabel htmlFor={`${id}-email`}>{content.email}</InputLabel>
              <TextField
                id={`${id}-email`}
                type="email"
                required
                placeholder={content.emailPlaceholder}
                value={email}
                onChange={(event) => onEmailChange(event.target.value)}
                autoComplete="username"
              />
            </Stack>
            <Stack sx={{ gap: 1 }}>
              <InputLabel htmlFor={`${id}-token`}>{content.password}</InputLabel>
              <TextField
                id={`${id}-token`}
                type={showPassword ? 'text' : 'password'}
                required
                placeholder={content.passwordPlaceholder}
                value={password}
                onChange={(event) => onPasswordChange(event.target.value)}
                autoComplete="off"
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label={showPassword ? content.hidePassword : content.showPassword}
                          onClick={onTogglePassword}
                          color="secondary"
                          size="small"
                        >
                          {showPassword ? (
                            <EyeOutlined aria-hidden="true" />
                          ) : (
                            <EyeInvisibleOutlined aria-hidden="true" />
                          )}
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />
            </Stack>
            <Button variant="contained" type="submit" size="large" fullWidth disabled={disabled}>
              {content.signInAction}
            </Button>
            <Link
              component="button"
              type="button"
              underline="none"
              color="text.primary"
              onClick={() => onHelp('password')}
              sx={{ alignSelf: 'flex-start' }}
            >
              {content.forgotPassword}
            </Link>
          </Stack>
        </Box>
      )}
    </Stack>
  )
}
