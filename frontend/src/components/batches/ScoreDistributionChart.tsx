/** Bar chart of overall assessment scores for the applicants in an intake. */
import { Typography } from '@mui/material'
import { BarChart } from '@mui/x-charts/BarChart'
import { scoreDistribution } from '../../domain/scoreDistribution'
import { useContent } from '../../hooks/useContent'
import MainCard from '../../mantis/components/MainCard'

export function ScoreDistributionChart({ scores }: { scores: (number | null)[] }) {
  const content = useContent('courseAnalytics')
  const bands = scoreDistribution(scores)
  const missing = scores.filter((score) => score === null).length
  return (
    <MainCard title={content.scoreTitle} subheader={content.scoreDescription(missing)}>
      {missing < scores.length ? (
        <BarChart
          aria-label={content.scoreTitle}
          height={240}
          hideLegend
          sx={{ '& .MuiChartsGrid-line': { strokeDasharray: '4 4' } }}
          margin={{ top: 16, right: 8, bottom: 0, left: 0 }}
          grid={{ horizontal: true }}
          borderRadius={4}
          xAxis={[
            {
              scaleType: 'band',
              data: bands.map((band) => content.scoreBand(band.from, band.to)),
              categoryGapRatio: 0.6,
              disableLine: true,
              disableTicks: true,
            },
          ]}
          yAxis={[{ tickMinStep: 1, disableLine: true, disableTicks: true, width: 32 }]}
          series={[
            {
              label: content.applicants,
              color: '#4096FF',
              data: bands.map((band) => band.count),
            },
          ]}
        />
      ) : (
        <Typography color="text.secondary">{content.noScores}</Typography>
      )}
    </MainCard>
  )
}
