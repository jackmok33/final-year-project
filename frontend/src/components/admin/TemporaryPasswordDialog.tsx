/** Shows a newly issued temporary password once, for the administrator to pass on. */
import { Alert, Button, Stack, TextField, Typography } from '@mui/material'
import { useState } from 'react'
import { useContent } from '../../hooks/useContent'
import CustomizedDialog from '../../mantis/components/CustomizedDialog'

export function TemporaryPasswordDialog({
  name,
  password,
  onClose,
}: {
  name: string
  password: string
  onClose: () => void
}) {
  const content = useContent('temporaryPasswordDialog')
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(password)
      setCopied(true)
    } catch {
      /* The password stays visible and selectable. */
    }
  }
  return (
    <CustomizedDialog open title={content.title} closeLabel={content.close} onClose={onClose}>
      <Stack spacing={2}>
        <Typography>{content.instructions(name)}</Typography>
        <Stack direction="row" sx={{ gap: 1, alignItems: 'center' }}>
          <TextField
            fullWidth
            value={password}
            slotProps={{
              htmlInput: {
                readOnly: true,
                'aria-label': content.password,
                style: { fontFamily: 'monospace' },
              },
            }}
            onFocus={(event) => event.target.select()}
          />
          <Button variant="outlined" onClick={() => void copy()} sx={{ flexShrink: 0 }}>
            {copied ? content.copied : content.copy}
          </Button>
        </Stack>
        <Alert severity="warning">{content.once}</Alert>
        <Button variant="contained" onClick={onClose} sx={{ alignSelf: 'flex-end' }}>
          {content.done}
        </Button>
      </Stack>
    </CustomizedDialog>
  )
}
