// @vitest-environment jsdom
/** Tests for AccessRequestsTable.tsx. */
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { tutor } from '../../test/fixtures'
import { renderPage } from '../../test/renderPage'
import { AccessRequestsTable } from './AccessRequestsTable'

const waiting = { ...tutor, active: false, pending: true, createdAt: '2026-12-28T10:00:00Z' }
describe('AccessRequestsTable', () => {
  it('shows who asked and when, and forwards each decision', async () => {
    const callbacks = { onApprove: vi.fn(), onReject: vi.fn() }
    const view = renderPage(<AccessRequestsTable users={[waiting]} busy={false} {...callbacks} />)
    expect(screen.getByText('Account requests (1)')).toBeInTheDocument()
    expect(screen.getByText(waiting.email)).toBeInTheDocument()
    expect(screen.getByText('28 Dec 2026')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: `Approve ${waiting.name}` }))
    await userEvent.click(screen.getByRole('button', { name: `Reject ${waiting.name}` }))
    expect(callbacks.onApprove).toHaveBeenCalledExactlyOnceWith(waiting)
    expect(callbacks.onReject).toHaveBeenCalledExactlyOnceWith(waiting)
    view.rerender(<AccessRequestsTable users={[waiting]} busy {...callbacks} />)
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
  })
})
