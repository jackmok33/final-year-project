/** Controlled create/edit account form used in the admin users dialog. */
import FormActions from '../../mantis/components/FormActions'
import { useId } from 'react'
import { useContent } from '../../hooks/useContent'
import {
  InputLabel,
  Box,
  Button,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
} from '@mui/material'
import type { User } from '../../domain/types'
import { ErrorNotice } from '../shared/common'

export function UserForm({
  form,
  setForm,
  saving,
  error,
  role,
  setRole,
  save,
  cancel,
  canGrantAdmin = false,
  statusLocked = false,
  onIssuePassword,
}: {
  form: User
  setForm: (user: User) => void
  saving: boolean
  error?: unknown
  role: 'both' | 'tutor' | 'admin'
  setRole: (role: 'both' | 'tutor' | 'admin') => void
  save: () => Promise<void>
  cancel: () => void
  /** Only the central administrator can choose an administrator role. */
  canGrantAdmin?: boolean
  /** The central administrator keeps the role and stays active. */
  statusLocked?: boolean
  onIssuePassword?: () => void
}) {
  const content = useContent('userForm')
  const fieldId = useId()
  return (
    <Box
      component="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!saving) void save()
      }}
    >
      <Stack spacing={2}>
        <Stack sx={{ gap: 1, minWidth: 0, flex: 1 }}>
          <InputLabel id={`${fieldId}-name-label`} htmlFor={`${fieldId}-name`} required>
            {content.name}
          </InputLabel>
          <TextField
            id={`${fieldId}-name`}
            required
            disabled={saving}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Stack>
        <Stack sx={{ gap: 1, minWidth: 0, flex: 1 }}>
          <InputLabel id={`${fieldId}-email-label`} htmlFor={`${fieldId}-email`} required>
            {content.email}
          </InputLabel>
          <TextField
            id={`${fieldId}-email`}
            required
            disabled={saving}
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </Stack>
        <Stack sx={{ gap: 1, minWidth: 0, flex: 1 }}>
          <InputLabel id={`${fieldId}-role-label`} htmlFor={`${fieldId}-role`}>
            {content.role}
          </InputLabel>
          <TextField
            slotProps={{ select: { labelId: `${fieldId}-role-label` } }}
            select
            disabled={saving}
            id={`${fieldId}-role`}
            value={role}
            onChange={(e) => setRole(e.target.value as 'both' | 'tutor' | 'admin')}
          >
            {!statusLocked && <MenuItem value="tutor">{content.admissionsTutor}</MenuItem>}
            {canGrantAdmin && <MenuItem value="admin">{content.administrator}</MenuItem>}
            {canGrantAdmin && <MenuItem value="both">{content.tutorAdministrator}</MenuItem>}
          </TextField>
        </Stack>
        <FormControlLabel
          control={
            <Switch
              color="secondary"
              disabled={saving || statusLocked}
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
            />
          }
          label={content.accountActive}
        />
        {onIssuePassword && (
          <Button
            type="button"
            variant="outlined"
            onClick={onIssuePassword}
            disabled={saving}
            sx={{ alignSelf: 'flex-start' }}
          >
            {content.issuePassword}
          </Button>
        )}
        <ErrorNotice error={error} />
        <FormActions>
          <Button type="button" onClick={cancel} disabled={saving}>
            {content.cancel}
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={saving || !form.name.trim() || !form.email.trim()}
          >
            {form.id ? content.saveAccount : content.createAccount}
          </Button>
        </FormActions>
      </Stack>
    </Box>
  )
}
