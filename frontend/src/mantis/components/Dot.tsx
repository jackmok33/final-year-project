// Adapted from full-version/src/components/@extended/Dot.tsx.
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import getColors from '../utils/getColors'
import type { ColorProps } from '../types'

interface Props {
  color?: ColorProps
  /** Exact fill for chart legends whose colour is not a palette name. */
  fill?: string
  size?: number
}

export default function Dot({ color = 'primary', fill, size = 8 }: Props) {
  const { main } = getColors(useTheme(), color)
  return (
    <Box
      component="span"
      aria-hidden="true"
      sx={{
        display: 'inline-block',
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: '50%',
        bgcolor: fill ?? main,
      }}
    />
  )
}
