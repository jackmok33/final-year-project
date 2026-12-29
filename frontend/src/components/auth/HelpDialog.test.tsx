// @vitest-environment jsdom
/** Tests for HelpDialog.tsx. */
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { renderPage } from '../../test/renderPage'
import { HelpDialog } from './HelpDialog'

describe('HelpDialog', () => {
  it('shows its explanation and closes from either button', async () => {
    const onClose = vi.fn()
    renderPage(
      <HelpDialog open title="Help" onClose={onClose}>
        Explanation
      </HelpDialog>,
    )
    expect(screen.getByRole('dialog', { name: 'Help' })).toHaveTextContent('Explanation')
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close help' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
