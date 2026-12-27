/** Add Programme dialog asking for a course name. */
import { useId } from 'react'
import { Stack, InputLabel, Button, DialogContentText, TextField } from '@mui/material'
import { useContent } from '../../hooks/useContent'
import CustomizedDialog from '../../mantis/components/CustomizedDialog'
import FormActions from '../../mantis/components/FormActions'
import { ErrorNotice } from '../shared/common'

export function CreateWorkspaceDialog({
  open,
  name,
  valid,
  saving,
  error,
  onNameChange,
  onClose,
  onSubmit,
}: {
  open: boolean
  name: string
  valid: boolean
  saving: boolean
  error: unknown
  onNameChange: (name: string) => void
  onClose: () => void
  onSubmit: () => void
}) {
  const content = useContent('createWorkspaceDialog')
  const fieldId = useId()
  return (
    <CustomizedDialog
      open={open}
      title={content.title}
      closeLabel={content.close}
      busy={saving}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!saving && valid) onSubmit()
        }}
      >
        <DialogContentText sx={{ mb: 2 }}>{content.description}</DialogContentText>
        <ErrorNotice error={error} />
        <Stack sx={{ gap: 1, minWidth: 0, mb: 2.5 }}>
          <InputLabel id={`${fieldId}-name-label`} htmlFor={`${fieldId}-name`} required>
            {content.name}
          </InputLabel>
          <TextField
            autoFocus
            fullWidth
            required
            id={`${fieldId}-name`}
            value={name}
            disabled={saving}
            onChange={(event) => onNameChange(event.target.value)}
            helperText={name.trim() && !valid ? content.invalidName : content.nameHint}
            error={!!name.trim() && !valid}
            sx={{ mt: 1 }}
          />
        </Stack>
        <FormActions>
          <Button onClick={onClose} disabled={saving}>
            {content.cancel}
          </Button>
          <Button type="submit" variant="contained" disabled={saving || !valid}>
            {saving ? content.adding : content.addCourse}
          </Button>
        </FormActions>
      </form>
    </CustomizedDialog>
  )
}
