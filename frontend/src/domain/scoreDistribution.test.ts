/** Tests for scoreDistribution.ts. */
import { expect, it } from 'vitest'
import { scoreDistribution } from './scoreDistribution'

it('places band edges once, keeps zero and 100, and skips missing scores', () => {
  const bands = scoreDistribution([0, 39.9, 40, 89.9, 90, 100, null])
  expect(bands.map((band) => band.count)).toEqual([2, 1, 0, 0, 0, 1, 2])
  expect(bands[0]).toMatchObject({ from: 0, to: 40 })
  expect(bands.at(-1)).toMatchObject({ from: 90, to: 100 })
})
