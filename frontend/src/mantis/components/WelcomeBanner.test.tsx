// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { ThemeProvider } from '@mui/material'
import { expect, it } from 'vitest'
import { theme } from '../../app/theme'
import '../../test/domSetup'
import WelcomeBanner from './WelcomeBanner'

it('shows the page text and action with decorative artwork', () => {
  render(
    <ThemeProvider theme={theme}>
      <WelcomeBanner
        title="Welcome back"
        description="Review evidence"
        action={<a href="/x">Go</a>}
      />
    </ThemeProvider>,
  )
  expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
  expect(screen.getByText('Review evidence')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Go' })).toBeInTheDocument()
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
})
