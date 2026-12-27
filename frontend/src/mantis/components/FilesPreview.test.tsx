// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import '../../test/domSetup'
import FilesPreview from './FilesPreview'

it('lists each file and removes the chosen one', async () => {
  const onRemove = vi.fn()
  const files = ['a.pdf', 'b.pdf'].map((name) => ({
    name,
    detail: '2 pages',
    removeLabel: `Remove ${name}`,
  }))
  const view = render(<FilesPreview files={files} onRemove={onRemove} />)
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  await userEvent.click(screen.getByRole('button', { name: 'Remove b.pdf' }))
  expect(onRemove).toHaveBeenCalledWith(1)
  view.rerender(<FilesPreview files={files} onRemove={onRemove} disabled />)
  expect(screen.getByRole('button', { name: 'Remove a.pdf' })).toBeDisabled()
  view.rerender(<FilesPreview files={[]} onRemove={onRemove} />)
  expect(screen.queryByRole('list')).not.toBeInTheDocument()
})
