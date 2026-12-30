/** Route guard that redirects signed-out users to /login and checks roles. */
import { Button, Stack } from '@mui/material'
import { Navigate, Outlet } from 'react-router-dom'
import { PROGRAMMES_PATH } from '../../app/paths'
import { admissionsApi, useMeQuery } from '../../app/api'
import { signOut } from '../../app/store'
import { useAppDispatch, useAppSelector } from '../../hooks/redux'
import { useContent } from '../../hooks/useContent'
import { signOutAccount } from '../../services/http/account'
import { ErrorNotice, Loading } from '../shared/common'

export function ProtectedRoute({ admin = false }: { admin?: boolean }) {
  const { userId: id, mustChangePassword } = useAppSelector((s) => s.session)
  const {
    data: user,
    error,
    isLoading,
  } = useMeQuery(undefined, {
    skip: !id || mustChangePassword,
    // Notices an ended session or a changed role.
    pollingInterval: 4_000,
  })
  if (!id) return <Navigate to="/login" replace />
  if (mustChangePassword) return <Navigate to="/set-password" replace />
  if (isLoading) return <Loading />
  // A short outage must not close the page, because it may hold an unsaved form.
  const outage = error && 'status' in error && error.status === 'UNAVAILABLE'
  if (!user || (error && !outage)) return <SessionError error={error} />
  if (!(admin ? user.roles.includes('admin') : user.roles.includes('tutor')))
    return <Navigate to={user.roles.includes('admin') ? '/admin/users' : PROGRAMMES_PATH} replace />
  return <Outlet />
}

function SessionError({ error }: { error: unknown }) {
  const content = useContent('protectedRoute')
  const dispatch = useAppDispatch()
  return (
    <Stack spacing={2} sx={{ maxWidth: 600, mx: 'auto', p: 4 }}>
      <ErrorNotice error={error} />
      <Button
        onClick={async () => {
          await signOutAccount().catch(() => undefined)
          dispatch(signOut())
          dispatch(admissionsApi.util.resetApiState())
        }}
      >
        {content.returnToDemoSignIn}
      </Button>
    </Stack>
  )
}
