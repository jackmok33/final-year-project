// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import '../../test/domSetup'
import Footer from './Footer'

it('shows the supplied text without template vendor links', () => {
  render(<Footer copyright="Copyright 2026" note="Tutors decide" />)
  expect(screen.getByRole('contentinfo')).toHaveTextContent('Copyright 2026Tutors decide')
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
})
