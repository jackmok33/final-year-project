// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material'
import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { theme } from '../../app/theme'
import '../../test/domSetup'
import AuthBackground from './AuthBackground'

it('draws the supplied decorative shapes outside the accessibility tree', () => {
  const { container } = render(
    <ThemeProvider theme={theme}>
      <AuthBackground />
    </ThemeProvider>,
  )
  expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
  expect(container.querySelectorAll('path')).toHaveLength(3)
})
