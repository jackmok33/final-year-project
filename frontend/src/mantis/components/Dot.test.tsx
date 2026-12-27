// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import '../../test/domSetup'
import Dot from './Dot'

it('uses an exact legend fill when supplied and stays out of the accessibility tree', () => {
  const { container } = render(<Dot fill="#389e0d" size={12} />)
  expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
  expect(container.firstChild).toHaveStyle({ backgroundColor: '#389e0d', width: '12px' })
})
