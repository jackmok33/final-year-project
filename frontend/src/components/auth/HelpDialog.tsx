/** Short explanation in a dialog, used on the signed-out screens. */
import { Button, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useContent } from '../../hooks/useContent'
import CustomizedDialog from '../../mantis/components/CustomizedDialog'

export function HelpDialog({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const content = useContent('helpDialog')
  return (
    <CustomizedDialog open={open} onClose={onClose} closeLabel={content.closeHelp} title={title}>
      <Typography>{children}</Typography>
      <Button onClick={onClose} sx={{ mt: 2 }}>
        {content.close}
      </Button>
    </CustomizedDialog>
  )
}
