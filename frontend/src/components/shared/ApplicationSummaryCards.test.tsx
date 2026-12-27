// @vitest-environment jsdom
/** Tests for ApplicationSummaryCards.tsx. */
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import '../../test/domSetup'
import { ApplicationSummaryCards } from './ApplicationSummaryCards'

it('shows totals, offers, rejections and pending reviews with the page hint', () => {
  render(
    <ApplicationSummaryCards
      totalHint="Applications for this intake"
      summary={{ total: 8, offers: 2, unconditional: 1, conditional: 1, reject: 3, pending: 4 }}
    />,
  )
  expect(screen.getAllByRole('heading').map((item) => item.textContent)).toEqual([
    'Applications',
    'Offers',
    'Rejected',
    'Pending reviews',
  ])
  for (const value of ['8', '2', '3', '4']) expect(screen.getByText(value)).toBeInTheDocument()
  expect(screen.getByText('Applications for this intake')).toBeInTheDocument()
})
