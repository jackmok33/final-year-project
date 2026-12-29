/** Tests for accounts.ts. */
import { describe, expect, it } from 'vitest'
import { administrator as central, tutor } from '../test/fixtures'
import { canChangeStatus, canIssuePassword, canManageAccount } from './accounts'

const second = { ...central, id: 'admin-b', centralAdmin: false }
describe('administrator permissions', () => {
  it.each([
    ['central over tutor', central, tutor, [true, true, true]],
    ['central over administrator', central, second, [true, true, true]],
    ['central over self', central, central, [true, false, false]],
    ['second over tutor', second, tutor, [true, true, true]],
    ['second over central', second, central, [false, false, false]],
    ['second over self', second, second, [false, false, false]],
    ['tutor over tutor', tutor, tutor, [false, false, false]],
    ['nobody', undefined, tutor, [false, false, false]],
  ] as const)('%s', (_label, actor, account, expected) => {
    expect([
      canManageAccount(actor, account),
      canChangeStatus(actor, account),
      canIssuePassword(actor, account),
    ]).toEqual(expected)
  })
})
