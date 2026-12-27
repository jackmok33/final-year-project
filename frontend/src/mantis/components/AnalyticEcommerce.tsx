// Adapted from full-version/src/components/cards/statistics/AnalyticEcommerce.tsx,
// with the icon position from cards/statistics/RoundIconCard.tsx.
import type { ReactNode } from 'react'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Avatar from './Avatar'
import MainCard from './MainCard'
import type { ColorProps } from '../types'

// Admissions metrics have no sales/trend text. The source card's compact
// title/count/supporting-text layout accepts the page's existing values.
interface Props {
  title: string
  count: string | number
  extra?: string
  icon?: ReactNode
  color?: ColorProps
}

export default function AnalyticEcommerce({ title, count, extra, icon, color = 'primary' }: Props) {
  return (
    <MainCard contentSX={{ p: 2.25 }}>
      <Stack
        direction="row"
        sx={{ gap: 1, justifyContent: 'space-between', alignItems: 'flex-start' }}
      >
        <Stack sx={{ gap: 0.5, minWidth: 0 }}>
          <Typography variant="h6" component="h2" color="text.secondary">
            {title}
          </Typography>
          <Typography variant="h3" component="p" sx={{ overflowWrap: 'anywhere' }}>
            {count}
          </Typography>
        </Stack>
        {icon && (
          <Avatar
            aria-hidden="true"
            variant="rounded"
            color={color}
            sx={{ display: { xs: 'none', sm: 'flex' }, fontSize: '1.25rem' }}
          >
            {icon}
          </Avatar>
        )}
      </Stack>
      {extra && (
        <Box sx={{ pt: 2.25 }}>
          <Typography variant="caption" color="text.secondary">
            {extra}
          </Typography>
        </Box>
      )}
    </MainCard>
  )
}
