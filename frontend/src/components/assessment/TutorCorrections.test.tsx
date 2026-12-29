// @vitest-environment jsdom
/** Tests for TutorCorrections.tsx. */
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import '../../test/domSetup'
import { correction } from '../../test/fixtures'
import { renderPage } from '../../test/renderPage'
import { TutorCorrections } from './TutorCorrections'

describe('TutorCorrections', () => {
  it('shows what the AI read beside the corrected fact and the reason', () => {
    renderPage(
      <TutorCorrections
        corrections={[
          correction,
          { ...correction, id: 'added', section: 'cv', original: null, value: 'National award' },
        ]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Academic performance' })).toBeInTheDocument()
    expect(screen.getByText('The AI read: Overall average: 71%')).toBeInTheDocument()
    expect(screen.getByText('Corrected to: Overall average: 74%')).toBeInTheDocument()
    expect(screen.getAllByText(`Reason: ${correction.reason}`)).toHaveLength(2)
    expect(screen.getByText('The AI had not listed this fact.')).toBeInTheDocument()
  })
  it('takes no space when nothing was corrected', () => {
    renderPage(<TutorCorrections corrections={[]} />)
    expect(screen.queryByText('Corrected facts')).not.toBeInTheDocument()
  })
})
