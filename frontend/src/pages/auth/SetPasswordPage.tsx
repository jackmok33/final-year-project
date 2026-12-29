/** Required step after signing in with a temporary password. */
import { Link, Stack, Typography } from '@mui/material'
import { Navigate, useNavigate } from 'react-router-dom'
import { admissionsApi } from '../../app/api'
import { signIn, signOut } from '../../app/store'
import { AuthScreen } from '../../components/auth/AuthScreen'
import { ChangePasswordForm } from '../../components/auth/ChangePasswordForm'
import { useAppDispatch, useAppSelector } from '../../hooks/redux'
import { useContent } from '../../hooks/useContent'
import { usePasswordChange } from '../../hooks/usePasswordChange'
import { signOutAccount } from '../../services/http/account'

export function SetPasswordPage() {
  const content = useContent('setPasswordPage')
  const { userId, mustChangePassword } = useAppSelector((s) => s.session)
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const password = usePasswordChange((account) => {
    dispatch(signIn(account))
    navigate('/', { replace: true })
  })
  if (!userId) return <Navigate to="/login" replace />
  if (!mustChangePassword) return <Navigate to="/" replace />
  return (
    <AuthScreen>
      <Stack spacing={3}>
        <Typography variant="h3" component="h2">
          {content.title}
        </Typography>
        <Typography color="text.secondary">{content.description}</Typography>
        <ChangePasswordForm {...password.form} />
        <Link
          component="button"
          type="button"
          underline="none"
          sx={{ alignSelf: 'flex-start' }}
          onClick={async () => {
            await signOutAccount().catch(() => undefined)
            dispatch(signOut())
            dispatch(admissionsApi.util.resetApiState())
          }}
        >
          {content.signOut}
        </Link>
      </Stack>
    </AuthScreen>
  )
}
