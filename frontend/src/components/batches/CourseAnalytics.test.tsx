// @vitest-environment jsdom
/** Tests for CourseAnalytics.tsx. */
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import '../../test/domSetup'
import { renderPage } from '../../test/renderPage'
import { CourseAnalytics } from './CourseAnalytics'

describe('CourseAnalytics', () => {
  it('shows the decision, batch and score sections for an intake with applicants', () => {
    renderPage(
      <CourseAnalytics
        total={10}
        counts={{ unconditional: 4, conditional: 3, reject: 1, pending: 2 }}
        batches={[]}
        scores={[70]}
      />,
    )
    for (const name of ['Decision overview', 'Decisions by batch', 'Overall score distribution'])
      expect(screen.getByRole('heading', { name })).toBeInTheDocument()
  })
  it('avoids empty charts when there are no applications', () => {
    renderPage(
      <CourseAnalytics
        total={0}
        counts={{ unconditional: 0, conditional: 0, reject: 0, pending: 0 }}
        batches={[]}
        scores={[]}
      />,
    )
    expect(screen.getByText('No applications in this intake yet.')).toBeInTheDocument()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })
})
