// @vitest-environment jsdom
/** Tests for ModuleCards.tsx. */
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import '../../test/domSetup'
import { programme } from '../../test/fixtures'
import { renderPage } from '../../test/renderPage'
import { ModuleCard, ModuleCards } from './ModuleCards'

describe('ModuleCards', () => {
  it('links each configured intake directly to the selected programme', () => {
    renderPage(
      <ModuleCards>
        <ModuleCard module={programme} years={['2025 / 26']} />
      </ModuleCards>,
    )
    expect(screen.getByRole('link', { name: 'Open CSML 25/26' })).toHaveAttribute(
      'href',
      '/programmes/programme-1/intakes/2025-26',
    )
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
  it('keeps each intake separate with its own counts and no combined total', () => {
    const summary = { total: 8, offers: 1, unconditional: 1, conditional: 0, reject: 1, pending: 6 }
    const summaries = {
      '2026 / 27': summary,
      '2025 / 26': { ...summary, total: 3, offers: 2, pending: 0 },
    }
    const years = ['2026 / 27', '2025 / 26']
    const view = renderPage(<ModuleCard module={programme} years={years} summaries={summaries} />)
    const row = (year: string) => screen.getByRole('link', { name: `Open CSML ${year}` })
    expect(row('26/27')).toHaveAccessibleDescription('Applications 8, offers 1, pending 6')
    expect(row('25/26')).toHaveAccessibleDescription('Applications 3, offers 2, pending 0')
    expect(screen.queryByText('11')).not.toBeInTheDocument()
    view.rerender(<ModuleCard module={programme} years={years} loading />)
    expect(screen.queryByText('8')).not.toBeInTheDocument()
    expect(screen.queryByText('—')).not.toBeInTheDocument()
    view.rerender(<ModuleCard module={programme} years={years} />)
    expect(screen.getAllByText('—')).toHaveLength(6)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    view.rerender(<ModuleCard module={programme} years={years} error="Sign in again." />)
    expect(screen.getByRole('alert')).toHaveTextContent('Sign in again.')
    expect(row('26/27')).toBeInTheDocument()
  })
  it('keeps descriptive saved intakes and internal programme identifiers encoded in links', () => {
    renderPage(
      <ModuleCard module={{ ...programme, id: 'programme/one' }} years={['Legacy %2F cohort']} />,
    )
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/programmes/programme%2Fone/intakes/~TGVnYWN5ICUyRiBjb2hvcnQ',
    )
  })
})
