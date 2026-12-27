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
  it('shows programme and intake counts only when they are known', () => {
    const summary = {
      total: 8,
      offers: 1,
      unconditional: 1,
      conditional: 0,
      reject: 1,
      pending: 6,
    }
    const view = renderPage(
      <ModuleCard
        module={programme}
        years={['2026 / 27', '2025 / 26']}
        summary={summary}
        summaries={{ '2026 / 27': summary, '2025 / 26': { ...summary, total: 0 } }}
      />,
    )
    expect(screen.getAllByRole('definition').map((item) => item.textContent)).toEqual([
      '8',
      '1',
      '6',
    ])
    expect(screen.getByText('8 applicants · 6 pending')).toBeInTheDocument()
    expect(screen.getByText('No applicants yet')).toBeInTheDocument()
    view.rerender(<ModuleCard module={programme} years={['2026 / 27']} loading />)
    expect(screen.getByText('Applications')).toBeInTheDocument()
    expect(screen.queryByText('8')).not.toBeInTheDocument()
    view.rerender(<ModuleCard module={programme} years={['2026 / 27']} />)
    expect(screen.queryByText('Applications')).not.toBeInTheDocument()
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
