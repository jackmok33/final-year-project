// @vitest-environment jsdom
/** Tests for TemporaryPasswordDialog.tsx. */
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { renderPage } from '../../test/renderPage'
import { TemporaryPasswordDialog } from './TemporaryPasswordDialog'

describe('TemporaryPasswordDialog', () => {
  it('shows, copies and closes the password', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderPage(<TemporaryPasswordDialog name="New tutor" password="abc-def" onClose={onClose} />)
    expect(screen.getByRole('textbox', { name: 'Temporary password' })).toHaveValue('abc-def')
    expect(screen.getByText(/Give this password to New tutor/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(await navigator.clipboard.readText()).toBe('abc-def')
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
  it('stays usable when the browser blocks copying', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'))
    renderPage(<TemporaryPasswordDialog name="New tutor" password="abc-def" onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
  })
})
