/** Admin users screen: account requests, the account table and the dialogs that change them. */
import PlusOutlined from '@ant-design/icons/PlusOutlined'
import { Alert, Button, Typography } from '@mui/material'
import { useState } from 'react'
import { useCommandMutation, useMeQuery, useUsersQuery } from '../../app/api'
import { AccessRequestsTable } from '../../components/admin/AccessRequestsTable'
import { AccountsTable } from '../../components/admin/AccountsTable'
import { TemporaryPasswordDialog } from '../../components/admin/TemporaryPasswordDialog'
import { UserForm } from '../../components/admin/UserForm'
import { Confirm, ErrorNotice, Loading, Page } from '../../components/shared/common'
import { canIssuePassword } from '../../domain/accounts'
import type { User } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import { useIsMounted } from '../../hooks/useIsMounted'
import CustomizedDialog from '../../mantis/components/CustomizedDialog'
import type { Command, CommandResult } from '../../services/contracts'

interface IssuedPassword {
  name: string
  password: string
}

export function UsersAccessPage() {
  const content = useContent('usersAccessPage')
  // New requests appear without reloading the page.
  const {
    currentData: users,
    isLoading,
    error,
  } = useUsersQuery(undefined, {
    pollingInterval: 10_000,
    skipPollingIfUnfocused: true,
  })
  const { data: actor } = useMeQuery()
  const [command, mutation] = useCommandMutation()
  const isMounted = useIsMounted()
  const [editing, setEditing] = useState<User | null>(null)
  const [confirming, setConfirming] = useState<{ action: ConfirmedAction; user: User }>()
  const [issued, setIssued] = useState<IssuedPassword>()
  const [notice, setNotice] = useState('')
  if (isLoading) return <Loading />
  const pending = users?.filter((user) => user.pending) ?? []

  function open(user: User) {
    setEditing(user)
    setNotice('')
  }
  function ask(action: ConfirmedAction, user: User) {
    mutation.reset()
    setNotice('')
    setConfirming({ action, user })
  }
  async function run(request: Command, onSaved: (result: CommandResult) => void) {
    if (mutation.isLoading) return
    setNotice('')
    try {
      const result = await command(request).unwrap()
      if (isMounted()) onSaved(result)
    } catch {
      /* The mutation error stays visible in the dialog or above the tables. */
    }
  }
  const setActive = (user: User, active: boolean, message: string) =>
    run({ op: 'user', user: { ...user, active } }, () => {
      setConfirming(undefined)
      setNotice(message)
    })
  function confirmed() {
    if (!confirming) return
    const { action, user } = confirming
    if (action === 'deactivate') void setActive(user, false, content.deactivated(user.name))
    else if (action === 'reject')
      void run({ op: 'rejectUser', id: user.id }, () => {
        setConfirming(undefined)
        setNotice(content.rejected(user.name))
      })
    else
      void run({ op: 'issuePassword', id: user.id }, (result) => {
        setConfirming(undefined)
        setIssued({ name: user.name, password: result.temporaryPassword! })
      })
  }

  return (
    <Page
      title={content.usersAccess}
      breadcrumbs={[
        { title: content.administration, to: '/admin' },
        { title: content.usersAccess, to: '/admin/users' },
      ]}
      subtitle={content.subtitle}
      actions={
        <Button
          variant="contained"
          startIcon={<PlusOutlined aria-hidden="true" />}
          onClick={() => open(emptyAccount())}
          disabled={!users}
        >
          {content.newAccount}
        </Button>
      }
    >
      <ErrorNotice error={error} />
      {!confirming && <ErrorNotice error={mutation.error} />}
      {notice && (
        <Alert severity="success" role="status">
          {notice}
        </Alert>
      )}
      {pending.length > 0 && (
        <AccessRequestsTable
          users={pending}
          busy={mutation.isLoading}
          onApprove={(user) =>
            void run({ op: 'approveUser', id: user.id }, () =>
              setNotice(content.approved(user.name)),
            )
          }
          onReject={(user) => ask('reject', user)}
        />
      )}
      {users && (
        <AccountsTable
          users={users.filter((user) => !user.pending)}
          actor={actor}
          onEdit={open}
          onToggleActive={(user) =>
            user.active
              ? ask('deactivate', user)
              : void setActive(user, true, content.reactivated(user.name))
          }
        />
      )}
      {editing && (
        <AccountEditor
          key={editing.id || 'new'}
          user={editing}
          actor={actor}
          onClose={() => setEditing(null)}
          onIssuePassword={() => {
            setEditing(null)
            ask('password', editing)
          }}
          onSaved={(name, result) => {
            setEditing(null)
            setNotice(content.accountSaved)
            if (result.temporaryPassword) setIssued({ name, password: result.temporaryPassword })
          }}
        />
      )}
      {confirming && (
        <Confirm
          open
          title={content[`${confirming.action}Title`](confirming.user.name)}
          busy={mutation.isLoading}
          onClose={() => {
            mutation.reset()
            setConfirming(undefined)
          }}
          onConfirm={confirmed}
        >
          <Typography>{content[`${confirming.action}Description`]}</Typography>
          <ErrorNotice error={mutation.error} />
        </Confirm>
      )}
      {issued && (
        <TemporaryPasswordDialog
          {...issued}
          onClose={() => {
            // Also drops the password from the request cache.
            mutation.reset()
            setIssued(undefined)
          }}
        />
      )}
    </Page>
  )
}

type ConfirmedAction = 'reject' | 'deactivate' | 'password'

function emptyAccount(): User {
  return {
    id: '',
    name: '',
    email: '',
    roles: ['tutor'],
    programmeIds: [],
    canPublishCriteria: false,
    active: true,
  }
}

// Closing or selecting another account unmounts this keyed draft.
function AccountEditor({
  user,
  actor,
  onClose,
  onIssuePassword,
  onSaved,
}: {
  user: User
  actor?: User
  onClose: () => void
  onIssuePassword: () => void
  onSaved: (name: string, result: CommandResult) => void
}) {
  const content = useContent('usersAccessPage')
  const [form, setForm] = useState<User>(structuredClone(user))
  const [command, mutation] = useCommandMutation()
  const isMounted = useIsMounted()
  const role = form.roles.length === 2 ? 'both' : form.roles[0]
  async function save() {
    if (mutation.isLoading) return
    try {
      const name = form.name.trim()
      const result = await command({
        op: 'user',
        user: { ...form, name, email: form.email.trim().toLowerCase() },
      }).unwrap()
      if (isMounted()) onSaved(name, result)
    } catch {
      /* The mutation error remains visible beside the unchanged draft. */
    }
  }
  function setRole(role: 'both' | 'tutor' | 'admin') {
    setForm({ ...form, roles: role === 'both' ? ['tutor', 'admin'] : [role] })
  }

  return (
    <CustomizedDialog
      open
      title={user.id ? content.editAccount : content.createAccount}
      closeLabel={content.closeAccount}
      onClose={onClose}
      busy={mutation.isLoading}
    >
      <UserForm
        form={form}
        setForm={setForm}
        saving={mutation.isLoading}
        error={mutation.error}
        role={role}
        setRole={setRole}
        save={save}
        cancel={onClose}
        canGrantAdmin={actor?.centralAdmin}
        statusLocked={user.centralAdmin}
        onIssuePassword={user.id && canIssuePassword(actor, user) ? onIssuePassword : undefined}
      />
    </CustomizedDialog>
  )
}
