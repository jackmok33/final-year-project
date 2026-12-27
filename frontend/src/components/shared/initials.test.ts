/** Tests for initials.ts. */
import { expect, it } from 'vitest'
import { initials } from './initials'

it.each([
  ['Carson Darrin', 'CD'],
  ['Jack · Demo tutor', 'JT'],
  ['Zoe', 'Z'],
  ['élodie van der Berg', 'ÉB'],
  ['  ', ''],
])('shortens %s to %s', (name, expected) => {
  expect(initials(name)).toBe(expected)
})
