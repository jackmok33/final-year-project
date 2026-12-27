/** Stacked bar chart comparing tutor decisions across upload batches. */
import { Typography } from '@mui/material'
import { BarChart } from '@mui/x-charts/BarChart'
import { outcomeColors } from '../../app/theme'
import type { BatchSummary } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import MainCard from '../../mantis/components/MainCard'

export function BatchOutcomeChart({ batches }: { batches: BatchSummary[] }) {
  const content = useContent('courseAnalytics')
  // The newest twelve batches keep the axis labels readable.
  const shown = [...batches].sort((a, b) => a.sequence - b.sequence).slice(-12)
  return (
    <MainCard
      title={content.batchTitle}
      subheader={content.batchDescription(shown.length, batches.length)}
    >
      {shown.length ? (
        <BarChart
          aria-label={content.batchTitle}
          height={280}
          margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
          grid={{ horizontal: true }}
          borderRadius={4}
          xAxis={[
            {
              scaleType: 'band',
              data: shown.map((batch) => content.batchName(batch.sequence)),
              categoryGapRatio: shown.length < 5 ? 0.8 : 0.6,
              disableLine: true,
              disableTicks: true,
            },
          ]}
          yAxis={[{ tickMinStep: 1, disableLine: true, disableTicks: true, width: 32 }]}
          series={(
            [
              ['unconditional', (batch: BatchSummary) => batch.unconditionalCount ?? 0],
              ['conditional', (batch: BatchSummary) => batch.conditionalCount ?? 0],
              ['reject', (batch: BatchSummary) => batch.rejectCount ?? 0],
              ['pending', (batch: BatchSummary) => batch.pendingReviewCount],
            ] as const
          ).map(([key, count]) => ({
            id: key,
            stack: 'decisions',
            label: content.outcomes[key],
            color: outcomeColors[key],
            data: shown.map(count),
          }))}
          slotProps={{
            legend: { position: { vertical: 'top', horizontal: 'start' }, sx: { mb: 1 } },
          }}
          sx={{
            '& .MuiChartsGrid-line': { strokeDasharray: '4 4' },
            '& .MuiBarElement-root': { stroke: '#FFFFFF', strokeWidth: 2 },
          }}
        />
      ) : (
        <Typography color="text.secondary">{content.noBatches}</Typography>
      )}
    </MainCard>
  )
}
