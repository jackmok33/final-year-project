// @vitest-environment jsdom
/** Tests for ApplicantProfileCard.tsx. */
import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import '../../test/domSetup'
import { ApplicantProfileCard } from './ApplicantProfileCard'

const base = {
  applicationId: 'APP-1',
  submittedAt: '2026-10-08T09:00:00Z',
  documentCount: 3,
}

it('shows supplied identity and facts, and leaves out details that are not known', () => {
  const view = render(
    <ApplicantProfileCard
      {...base}
      name="Carson Darrin"
      studentId="247"
      university="Synthetic University"
    >
      <p>Review summary</p>
    </ApplicantProfileCard>,
  )
  expect(screen.getByText('Carson Darrin')).toBeInTheDocument()
  expect(screen.getByText('Student ID 247')).toBeInTheDocument()
  expect(screen.getByText('Review summary')).toBeInTheDocument()
  const details = () => within(screen.getByRole('list', { name: 'Application details' }))
  expect(details().getByText('Synthetic University')).toBeInTheDocument()
  view.rerender(
    <ApplicantProfileCard {...base} name="SYN-150" studentId="SYN-150" university="">
      <p>Review summary</p>
    </ApplicantProfileCard>,
  )
  expect(screen.queryByText(/Student ID/)).not.toBeInTheDocument()
  expect(details().queryByText('University')).not.toBeInTheDocument()
  expect(details().getAllByRole('listitem')).toHaveLength(3)
})
