/** Tests for hash.ts. */
import { describe, expect, it } from 'vitest'
import { sha256 } from './hash'

describe('sha256', () => {
  it('hashes PDF bytes deterministically for tamper verification', async () => {
    expect(await sha256(new Blob(['abc']))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
    expect(await sha256(new Blob(['abcd']))).not.toBe(await sha256(new Blob(['abc'])))
  })
})
