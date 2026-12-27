// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import '../../test/domSetup'
import EmptyTable from './EmptyTable'

it('announces the message and keeps the artwork decorative', () => {
  const { container } = render(<EmptyTable msg="No applicants match your filters." />)
  expect(screen.getByRole('status')).toHaveTextContent('No applicants match your filters.')
  expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
})
