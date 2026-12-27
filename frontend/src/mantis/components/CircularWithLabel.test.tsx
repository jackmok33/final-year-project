// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import '../../test/domSetup'
import CircularWithLabel from './CircularWithLabel'

it('announces a real score, including zero, and draws no progress without one', () => {
  const view = render(<CircularWithLabel value={0} label="0" ariaLabel="Overall score" />)
  expect(screen.getByRole('meter', { name: 'Overall score' })).toHaveAttribute('aria-valuenow', '0')
  view.rerender(<CircularWithLabel value={null} label="—" ariaLabel="Overall score" />)
  expect(screen.queryByRole('meter')).not.toBeInTheDocument()
  expect(screen.getByText('—')).toBeInTheDocument()
})
