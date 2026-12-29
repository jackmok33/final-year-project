/** Display copy and accessibility labels for the TemporaryPasswordDialog component. */
export const temporaryPasswordDialogContent = {
  title: 'Temporary password',
  close: 'Close temporary password',
  password: 'Temporary password',
  instructions: (name: string) =>
    `Give this password to ${name} in person or by phone. It works for 3 days, and they choose their own password when they sign in.`,
  once: 'You will not be able to see this password again after closing this window.',
  copy: 'Copy',
  copied: 'Copied',
  done: 'Done',
} as const
