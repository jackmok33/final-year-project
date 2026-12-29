// @vitest-environment jsdom
/** Tests for ReviewFlags.tsx. */
import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import '../../test/domSetup'
import { run } from '../../test/fixtures'
import { renderPage } from '../../test/renderPage'
import { ReviewFlags } from './ReviewFlags'

describe('ReviewFlags', () => {
  it('opens the correction for the section a flag is about, with permission', async () => {
    const flagged = {
      ...run,
      flags: [
        { code: 'CV_NEEDS_REVIEW', message: 'Check transcript', critical: true },
        { code: 'SUMMARY_NEEDS_REVIEW', message: 'Check summary', critical: true },
      ],
    }
    const onCorrect = vi.fn()
    const view = renderPage(<ReviewFlags run={flagged} onCorrect={onCorrect} canCorrect />)
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Check transcript')
    await userEvent.click(screen.getByRole('button', { name: 'Update detail' }))
    expect(onCorrect).toHaveBeenLastCalledWith('cv')
    await userEvent.click(screen.getByRole('button', { name: 'Correct a fact' }))
    expect(onCorrect).toHaveBeenLastCalledWith()
    view.rerender(<ReviewFlags run={flagged} onCorrect={onCorrect} canCorrect={false} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
  it('omits backend placeholders and raw codes', () => {
    renderPage(
      <ReviewFlags
        run={{
          ...run,
          flags: [{ code: 'BACKEND_UNAVAILABLE', message: 'Backend unavailable', critical: true }],
        }}
        onCorrect={vi.fn()}
        canCorrect
      />,
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('BACKEND_UNAVAILABLE')).not.toBeInTheDocument()
  })
})
