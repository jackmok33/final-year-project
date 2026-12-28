/** Display copy and accessibility labels for the RegisterForm component. */
import { changePasswordFormContent } from './ChangePasswordForm.content'

export const registerFormContent = {
  title: 'Request an account',
  description: 'An administrator approves each new account before it can be used.',
  name: 'Full name',
  email: 'Work email',
  password: 'Password',
  confirmPassword: 'Confirm password',
  hint: changePasswordFormContent.hint,
  mismatch: 'Passwords must match.',
  submit: 'Send request',
  sending: 'Sending…',
  haveAccount: 'Already have an account?',
} as const
