// @vitest-environment jsdom
/** Tests for ScoreDistributionChart.tsx. */
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { ScoreDistributionChart } from './ScoreDistributionChart'

const chart = vi.hoisted(() => vi.fn())
vi.mock('@mui/x-charts/BarChart', () => ({
  BarChart: (props: unknown) => {
    chart(props)
    return <div data-testid="chart" />
  },
}))

it('charts known scores, reports missing ones and never invents a value', () => {
  const view = render(<ScoreDistributionChart scores={[0, 72, 78.4, null]} />)
  const props = chart.mock.lastCall![0]
  expect(props.xAxis[0].data).toEqual([
    'Under 40',
    '40–49',
    '50–59',
    '60–69',
    '70–79',
    '80–89',
    '90–100',
  ])
  expect(props.series[0].data).toEqual([1, 0, 0, 0, 2, 0, 0])
  expect(screen.getByText(/1 applicant without a score not shown/)).toBeInTheDocument()
  view.rerender(<ScoreDistributionChart scores={[null]} />)
  expect(screen.queryByTestId('chart')).not.toBeInTheDocument()
  expect(screen.getByText('No assessment scores in this intake yet.')).toBeInTheDocument()
})
