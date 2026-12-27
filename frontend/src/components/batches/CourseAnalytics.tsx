/** Analytics tab: decision donut, decisions per batch and the score distribution. */
import { Alert, Box, Stack } from '@mui/material'
import type { BatchSummary } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import { BatchOutcomeChart } from './BatchOutcomeChart'
import { OutcomeDonut } from './OutcomeDonut'
import { ScoreDistributionChart } from './ScoreDistributionChart'

export interface AnalyticsCounts {
  unconditional: number
  conditional: number
  reject: number
  pending: number
}

export function CourseAnalytics({
  counts,
  total,
  batches,
  scores,
}: {
  counts: AnalyticsCounts
  total: number
  batches: BatchSummary[]
  scores: (number | null)[]
}) {
  const content = useContent('courseAnalytics')
  if (!total) return <Alert severity="info">{content.noData}</Alert>
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,5fr) minmax(0,7fr)' },
        gap: { xs: 2, md: 2.75 },
      }}
    >
      <OutcomeDonut counts={counts} total={total} />
      <Stack sx={{ gap: { xs: 2, md: 2.75 }, minWidth: 0 }}>
        <BatchOutcomeChart batches={batches} />
        <ScoreDistributionChart scores={scores} />
      </Stack>
    </Box>
  )
}
