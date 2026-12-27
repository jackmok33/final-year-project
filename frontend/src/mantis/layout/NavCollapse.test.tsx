// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { renderPage } from '../../test/renderPage'
import NavCollapse from './NavCollapse'

const child = { id: 'a', label: '26/27', to: '/a', selected: false, ariaLabel: 'Open CSML 26/27' }
const props = { label: 'CSML', caption: 'Machine Learning', icon: <span />, items: [child] }

describe('NavCollapse', () => {
  it('opens the group that holds the current page and lets the user toggle it', async () => {
    const onNavigate = vi.fn()
    const view = renderPage(<NavCollapse {...props} onNavigate={onNavigate} />)
    const group = screen.getByRole('button', { name: /^CSML/ })
    expect(group).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    await userEvent.click(group)
    await userEvent.click(screen.getByRole('link', { name: 'Open CSML 26/27' }))
    expect(onNavigate).toHaveBeenCalledOnce()
    await userEvent.click(group)
    await waitFor(() => expect(screen.queryByRole('link')).not.toBeInTheDocument())
    view.unmount()
    renderPage(
      <NavCollapse {...props} items={[{ ...child, selected: true }]} onNavigate={onNavigate} />,
    )
    expect(screen.getByRole('link', { name: 'Open CSML 26/27' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
  it('offers the same children in a menu when only icons are shown', async () => {
    const onNavigate = vi.fn()
    renderPage(<NavCollapse {...props} drawerOpen={false} onNavigate={onNavigate} />)
    const group = screen.getByRole('button', { name: 'CSML' })
    expect(group).toHaveAttribute('aria-haspopup', 'menu')
    await userEvent.click(group)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    await userEvent.click(group)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Open CSML 26/27' }))
    expect(onNavigate).toHaveBeenCalledOnce()
  })
})
