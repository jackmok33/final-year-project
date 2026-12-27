// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import '../../test/domSetup'
import HeaderSort from './HeaderSort'

it('is decorative and highlights only the active direction', () => {
  const { container, rerender } = render(<HeaderSort direction="asc" />)
  const colour = (name: string) => getComputedStyle(container.querySelector(name)!).color
  expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
  const active = colour('.caret-up')
  expect(colour('.caret-down')).not.toBe(active)
  rerender(<HeaderSort direction="desc" />)
  expect(colour('.caret-down')).toBe(active)
})
