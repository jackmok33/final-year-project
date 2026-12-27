// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import '../../test/domSetup'
import NavUser from './NavUser'

it('shows name and role only while the drawer has room for them', () => {
  const props = { name: 'Demo tutor', role: 'Admissions tutor', initials: 'DT' }
  const view = render(<NavUser {...props} />)
  expect(screen.getByText('Demo tutor')).toBeInTheDocument()
  expect(screen.getByText('Admissions tutor')).toBeInTheDocument()
  view.rerender(<NavUser {...props} drawerOpen={false} />)
  expect(screen.queryByText('Demo tutor')).not.toBeInTheDocument()
  expect(screen.getByText('DT')).toBeInTheDocument()
})
