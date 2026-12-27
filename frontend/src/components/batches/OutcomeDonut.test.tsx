// @vitest-environment jsdom
/** Tests for OutcomeDonut.tsx. */
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import '../../test/domSetup'
import { OutcomeDonut } from './OutcomeDonut'

it('labels every outcome with its count and share of all applicants', () => {
  render(
    <OutcomeDonut
      total={10}
      counts={{ unconditional: 4, conditional: 3, reject: 1, pending: 2 }}
    />,
  )
  expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'Unconditional440%',
    'Conditional330%',
    'Reject110%',
    'Pending220%',
  ])
  expect(screen.getByText('10')).toBeInTheDocument()
})
