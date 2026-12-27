// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import '../../test/domSetup'
import LinearWithLabel from './LinearWithLabel'

it('shows the supplied label once and keeps the bar within range', () => {
  const { container } = render(
    <LinearWithLabel value={120} label="Score: 88/100" sx={{ width: 200 }} />,
  )
  expect(screen.getByText('Score: 88/100')).toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  expect(container.querySelector('.MuiLinearProgress-root')).toHaveAttribute('aria-valuenow', '100')
})
