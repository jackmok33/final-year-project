// Adapted from full-version/src/components/@extended/progress/LinearWithLabel.tsx.
// The caller supplies the label, because a score is not always a rounded percentage.
import Box from '@mui/material/Box'
import LinearProgress, { type LinearProgressProps } from '@mui/material/LinearProgress'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { ReactNode } from 'react'

interface Props extends Omit<LinearProgressProps, 'variant'> {
  value: number
  label: ReactNode
  /** Reserved label width, so bars line up down a column. */
  labelWidth?: number
}

export default function LinearWithLabel({ value, label, labelWidth = 35, sx, ...others }: Props) {
  return (
    <Stack
      component="span"
      direction="row"
      sx={[{ alignItems: 'center', gap: 1 }, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      <Box component="span" sx={{ flex: 1, minWidth: 40 }}>
        {/* The label already states the value. */}
        <LinearProgress
          aria-hidden="true"
          variant="determinate"
          value={Math.max(0, Math.min(100, value))}
          {...others}
        />
      </Box>
      <Typography
        component="span"
        variant="body2"
        sx={{ minWidth: labelWidth, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
      >
        {label}
      </Typography>
    </Stack>
  )
}
