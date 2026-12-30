// @vitest-environment jsdom
/** Tests for BatchOutcomeChart.tsx. */
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import type { BatchSummary } from '../../domain/types'
import { BatchOutcomeChart } from './BatchOutcomeChart'

const chart = vi.hoisted(() => vi.fn())
vi.mock('@mui/x-charts/BarChart', () => ({
  BarChart: (props: unknown) => {
    chart(props)
    return <div data-testid="chart" />
  },
}))

const batch = (sequence: number, counts: Partial<BatchSummary> = {}): BatchSummary => ({
  id: `batch-${sequence}`,
  programmeId: 'programme-1',
  intakeYear: '2026 / 27',
  uploadedAt: '2026-10-08T09:00:00Z',
  uploadedBy: 'tutor-a',
  filename: 'applicants.zip',
  source: 'zip',
  progress: { assessed: 0, queued: 0, processing: 0, failed: 0 },
  sequence,
  applicantCount: 5,
  pendingReviewCount: 0,
  ...counts,
})

describe('BatchOutcomeChart', () => {
  beforeEach(() => chart.mockClear())
  it('stacks the four outcomes for each batch in upload order', () => {
    render(
      <BatchOutcomeChart
        batches={[
          batch(2, { unconditionalCount: 1, conditionalCount: 2, rejectCount: 3 }),
          batch(1, { pendingReviewCount: 5 }),
        ]}
      />,
    )
    const props = chart.mock.lastCall![0]
    expect(props.xAxis[0].data).toEqual(['Batch 1', 'Batch 2'])
    expect(
      props.series.map((series: { label: string; data: number[]; stack: string }) => [
        series.label,
        series.stack,
        series.data,
      ]),
    ).toEqual([
      ['Unconditional', 'decisions', [0, 1]],
      ['Conditional', 'decisions', [0, 2]],
      ['Reject', 'decisions', [0, 3]],
      ['Pending', 'decisions', [5, 0]],
    ])
  })
  it('keeps the newest twelve batches and explains an empty intake', () => {
    const view = render(
      <BatchOutcomeChart batches={Array.from({ length: 14 }, (_, index) => batch(index + 1))} />,
    )
    const data = chart.mock.lastCall![0].xAxis[0].data
    expect(data).toHaveLength(12)
    expect(data[0]).toBe('Batch 3')
    expect(screen.getByText(/newest 12 of 14 upload batches/)).toBeInTheDocument()
    view.rerender(<BatchOutcomeChart batches={[]} />)
    expect(screen.queryByTestId('chart')).not.toBeInTheDocument()
    expect(screen.getByText('No upload batches in this intake yet.')).toBeInTheDocument()
  })
})
