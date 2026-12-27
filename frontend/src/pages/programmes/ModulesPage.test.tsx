// @vitest-environment jsdom
/** Tests for ModulesPage.tsx. */
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { otherProgramme, programme, tutor } from '../../test/fixtures'
import {
  apiMocks,
  command,
  dispatch,
  queryResult,
  resetPageMocks,
  unwrap,
  workspaceMock,
} from '../../test/pageMocks'
import { renderPage } from '../../test/renderPage'
import { ModulesPage } from './ModulesPage'
vi.mock('../../app/api', async () => (await import('../../test/pageMocks')).apiMocks)
vi.mock('../../app/store', async () => (await import('../../test/pageMocks')).storeMocks)
vi.mock('../../hooks/redux', async () => (await import('../../test/pageMocks')).reduxMocks)
vi.mock('../../hooks/useWorkspace', async () => ({
  useWorkspace: (await import('../../test/pageMocks')).workspaceMock,
}))
describe('module workspace creation', () => {
  beforeEach(resetPageMocks)
  it('adds a course by name, opens its authorised programme destination and closes the dialog', async () => {
    unwrap.mockResolvedValue({ id: 'workspace-new' })
    renderPage(<ModulesPage />, '/programmes', '*')
    await userEvent.click(screen.getByRole('button', { name: 'Add Programme' }))
    const input = screen.getByRole('textbox', { name: 'Programme name' })
    expect(input).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Add Programme' })).toBeDisabled()
    await userEvent.type(input, '  Data Science & AI MSc  ')
    await userEvent.keyboard('{Enter}')
    expect(command).toHaveBeenCalledWith({ op: 'workspace', name: 'Data Science & AI MSc' })
    await waitFor(() =>
      expect(screen.getByLabelText('Current URL')).toHaveTextContent('/programmes/workspace-new'),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
  it('allows creating the first workspace without an assigned course and resets cancelled drafts', async () => {
    workspaceMock.mockReturnValue({ user: tutor, programmes: [], programme: undefined })
    renderPage(<ModulesPage />, '/programmes', '*')
    expect(screen.getByRole('alert')).toHaveTextContent('do not have access')
    await userEvent.click(screen.getByRole('button', { name: 'Add Programme' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Programme name' }), 'Draft')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Add Programme' }))
    expect(screen.getByRole('textbox', { name: 'Programme name' })).toHaveValue('')
    expect(command).not.toHaveBeenCalled()
  })
  it('keeps failed drafts editable and rejects names longer than 100 characters', async () => {
    unwrap.mockRejectedValue({ data: 'Storage unavailable' })
    renderPage(<ModulesPage />, '/programmes', '*')
    dispatch.mockClear()
    await userEvent.click(screen.getByRole('button', { name: 'Add Programme' }))
    const input = screen.getByRole('textbox', { name: 'Programme name' })
    await userEvent.type(input, 'COMP0003')
    await userEvent.click(screen.getByRole('button', { name: 'Add Programme' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Storage unavailable')
    expect(input).toHaveValue('COMP0003')
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'ui/selectProgramme' }),
    )
    await userEvent.clear(input)
    await userEvent.type(input, 'x'.repeat(101))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Programme' })).toBeDisabled()
  })
  it('does not redirect when workspace creation finishes after leaving the screen', async () => {
    let finish!: (result: { id?: string }) => void
    unwrap.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const view = renderPage(<ModulesPage />, '/programmes', '*')
    await userEvent.click(screen.getByRole('button', { name: 'Add Programme' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Programme name' }), 'New programme')
    await userEvent.click(screen.getByRole('button', { name: 'Add Programme' }))
    view.rerender(<p>Another screen</p>)
    await act(async () => {
      finish({ id: 'late-workspace' })
    })
    expect(screen.getByLabelText('Current URL')).toHaveTextContent('/programmes')
  })
})
describe('module and intake selection', () => {
  beforeEach(resetPageMocks)
  it('renders module cards and keeps unassigned modules out of the page', () => {
    workspaceMock.mockReturnValue({
      user: tutor,
      programmes: [{ ...programme, name: 'Legacy course title' }],
      isLoading: false,
    })
    renderPage(<ModulesPage />, '/programmes', '*')
    expect(screen.getByRole('link', { name: 'Open Legacy course title 26/27' })).toHaveAttribute(
      'href',
      '/programmes/programme-1/intakes/2026-27',
    )
    expect(screen.getByRole('heading', { name: 'Legacy course title' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: '26/27' })).toHaveLength(1)
    expect(screen.queryByText(programme.code)).not.toBeInTheDocument()
    expect(screen.queryByText(programme.department)).not.toBeInTheDocument()
    expect(screen.queryByText(otherProgramme.name)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Programme' })).toHaveAttribute('href', '/programmes')
    expect(screen.getByRole('link', { name: 'Programme' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getAllByRole('link', { name: /^Open / })).toHaveLength(3)
    for (const link of screen.getAllByRole('link', { name: /^Open / }))
      expect(link.getAttribute('href')).toMatch(/^\/programmes\/programme-1\/intakes\//)
    expect(screen.queryByRole('link', { name: 'Open Legacy course title' })).not.toBeInTheDocument()
  })
  it('opens the selected intake directly from programme cards', async () => {
    apiMocks.useProgrammeIntakesQuery.mockReturnValue(
      queryResult([
        { programmeId: programme.id, years: ['2026 / 27', '2025 / 26', '2024 / 25', '2020 / 21'] },
      ]),
    )
    renderPage(<ModulesPage />, '/programmes', '*')
    for (const year of ['26/27', '25/26', '24/25', '20/21']) {
      expect(screen.getByRole('link', { name: `Open CSML ${year}` })).toBeInTheDocument()
    }
    await userEvent.click(screen.getByRole('link', { name: 'Open CSML 25/26' }))
    expect(screen.getByLabelText('Current URL')).toHaveTextContent(
      '/programmes/programme-1/intakes/2025-26',
    )
    expect(command).not.toHaveBeenCalled()
  })
  it('shows module loading and lookup failures without inventing counts', () => {
    workspaceMock.mockReturnValue({ programmes: [], isLoading: true })
    const view = renderPage(<ModulesPage />, '/programmes', '*')
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    workspaceMock.mockReturnValue({ programmes: [], error: { data: 'Storage unavailable' } })
    view.rerender(<ModulesPage />)
    expect(screen.getByRole('alert')).toHaveTextContent('Storage unavailable')
  })
})
