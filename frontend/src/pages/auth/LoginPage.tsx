/** Sign-in screen: email and password login and redirect by role. */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { admissionsApi } from '../../app/api'
import { signIn } from '../../app/store'
import { useAppDispatch } from '../../hooks/redux'
import { AuthScreen } from '../../components/auth/AuthScreen'
import { DemoSignIn } from '../../components/auth/DemoSignIn'
import { HelpDialog } from '../../components/auth/HelpDialog'
import { PROGRAMMES_PATH } from '../../app/paths'
import { useContent } from '../../hooks/useContent'
import { useIsMounted } from '../../hooks/useIsMounted'
import { signInAccount } from '../../services/http/account'
import { errorMessage } from '../../services/errors'

export function LoginPage() {
  const content = useContent('loginPage')
  const [isLoading, setIsLoading] = useState(false)
  const isMounted = useIsMounted()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [loginError, setLoginError] = useState('')
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  async function login() {
    if (isLoading) return
    setIsLoading(true)
    setLoginError('')
    try {
      const account = await signInAccount(email, password)
      if (!isMounted()) return
      setPassword('')
      dispatch(admissionsApi.util.resetApiState())
      dispatch(signIn(account))
      navigate(account.roles.includes('tutor') ? PROGRAMMES_PATH : '/admin/users')
    } catch (error) {
      if (isMounted()) setLoginError(errorMessage(error, content.signInFailed))
    } finally {
      if (isMounted()) setIsLoading(false)
    }
  }
  return (
    <AuthScreen>
      <DemoSignIn
        disabled={isLoading}
        email={email}
        password={password}
        showPassword={showPassword}
        onEmailChange={(value) => {
          setEmail(value)
          setLoginError('')
        }}
        onPasswordChange={setPassword}
        onTogglePassword={() => setShowPassword(!showPassword)}
        onRegister={() => navigate('/register')}
        onHelp={() => setHelpOpen(true)}
        error={loginError}
        isLoading={isLoading}
        login={login}
      />
      <HelpDialog open={helpOpen} title={content.passwordTitle} onClose={() => setHelpOpen(false)}>
        {content.passwordDescription}
      </HelpDialog>
    </AuthScreen>
  )
}
