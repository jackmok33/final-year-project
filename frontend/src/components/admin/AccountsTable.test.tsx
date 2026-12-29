// @vitest-environment jsdom
/** Tests for AccountsTable.tsx. */
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { administrator, tutor } from '../../test/fixtures'
import { renderPage } from '../../test/renderPage'
import { AccountsTable } from './AccountsTable'

describe('AccountsTable', () => {
  it('shows only identity, readable roles, status and editing actions', async () => {
    const onEdit = vi.fn()
    const onToggleActive = vi.fn()
    renderPage(
      <AccountsTable
        users={[
          tutor,
          administrator,
          { ...tutor, id: 'both', name: 'Both roles', roles: ['tutor', 'admin'], active: false },
        ]}
        actor={administrator}
        onEdit={onEdit}
        onToggleActive={onToggleActive}
      />,
    )
    expect(screen.getAllByRole('columnheader').map((column) => column.textContent)).toEqual([
      'User',
      'Role',
      'Status',
      'Actions',
    ])
    const rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[0]).getByText('Admissions tutor')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Central administrator')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Tutor + administrator')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Inactive')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: `Edit ${tutor.name}` }))
    expect(onEdit).toHaveBeenCalledWith(tutor)
    await userEvent.click(screen.getByRole('button', { name: `Deactivate ${tutor.name}` }))
    await userEvent.click(screen.getByRole('button', { name: 'Reactivate Both roles' }))
    expect(onToggleActive.mock.calls.map(([user]) => user.id)).toEqual([tutor.id, 'both'])
    expect(within(rows[1]).getAllByRole('button')).toHaveLength(1)
  })
  it('hides actions on administrator accounts from other administrators', () => {
    const second = { ...administrator, id: 'admin-b', centralAdmin: false }
    renderPage(
      <AccountsTable
        users={[tutor, administrator, second]}
        actor={second}
        onEdit={vi.fn()}
        onToggleActive={vi.fn()}
      />,
    )
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).queryAllByRole('button').length)).toEqual([2, 0, 0])
  })
  it('shows an empty state in the table', () => {
    renderPage(<AccountsTable users={[]} onEdit={vi.fn()} onToggleActive={vi.fn()} />)
    expect(screen.getByRole('cell', { name: 'No accounts found.' })).toHaveAttribute('colspan', '4')
  })
})
