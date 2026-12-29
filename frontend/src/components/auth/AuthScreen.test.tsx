// @vitest-environment jsdom
/** Tests for AuthScreen.tsx. */
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import '../../test/domSetup'
import { renderPage } from '../../test/renderPage'
import { AuthScreen } from './AuthScreen'

describe('AuthScreen', () => {
  it.each(['About Us', 'Terms and Conditions'])('opens %s and restores focus', async (title) => {
    renderPage(<AuthScreen>Form content</AuthScreen>)
    expect(screen.getByText('Form content')).toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: title })
    await userEvent.click(trigger)
    expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Close help' }))
    await waitFor(() => expect(trigger).toHaveFocus())
  })
})
