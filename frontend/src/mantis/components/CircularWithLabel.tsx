// Adapted from full-version/src/components/@extended/progress/{CircularWithLabel,CircularWithPath}.tsx.
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'

interface Props {
  /** 0–100, or null when there is no value to draw. */
  value: number | null
  label: string
  ariaLabel: string
  size?: number
}

export default function CircularWithLabel({ value, label, ariaLabel, size = 112 }: Props) {
  return (
    <Box sx={{ position: 'relative', display: 'inline-flex' }}>
      <CircularProgress
        aria-hidden="true"
        variant="determinate"
        value={100}
        size={size}
        thickness={4}
        sx={{ color: 'grey.200' }}
      />
      {value !== null && (
        // A score is a measurement, not loading progress, so it is announced as a meter.
        <CircularProgress
          role="meter"
          variant="determinate"
          value={Math.max(0, Math.min(100, value))}
          size={size}
          thickness={4}
          aria-label={ariaLabel}
          sx={{
            position: 'absolute',
            left: 0,
            '& .MuiCircularProgress-circle': { strokeLinecap: 'round' },
          }}
        />
      )}
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Typography variant="h3" component="p">
          {label}
        </Typography>
      </Box>
    </Box>
  )
}
