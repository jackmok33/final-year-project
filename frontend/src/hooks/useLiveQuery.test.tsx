// @vitest-environment jsdom
/** Tests for useLiveQuery.ts. */
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../test/domSetup'
import { application, applicationListItem, detail, programme, run } from '../test/fixtures'
import { apiMocks, queryResult, resetPageMocks } from '../test/pageMocks'
import type { EnglishTestCheck } from '../domain/types'
import {
  QUIET_INTERVAL,
  useLiveApplication,
  useLiveApplications,
  WORKING_INTERVAL,
} from './useLiveQuery'

vi.mock('../app/api', async () => (await import('../test/pageMocks')).apiMocks)
beforeEach(resetPageMocks)

const interval = (pollingInterval: number) => expect.objectContaining({ pollingInterval })

describe('live applicant queries', () => {
  it('refreshes an applicant often only while the AI is working on it', () => {
    const { rerender } = renderHook(() => useLiveApplication(application.id))
    expect(apiMocks.useApplicationQuery).toHaveBeenLastCalledWith(
      application.id,
      interval(QUIET_INTERVAL),
    )
    const checking = { status: 'running' } as EnglishTestCheck
    apiMocks.useApplicationQuery.mockReturnValue(
      queryResult({ ...detail, application: { ...application, englishTestCheck: checking } }),
    )
    rerender()
    expect(apiMocks.useApplicationQuery).toHaveBeenLastCalledWith(
      application.id,
      interval(WORKING_INTERVAL),
    )
    apiMocks.useApplicationQuery.mockReturnValue(queryResult(detail))
    rerender()
    expect(apiMocks.useApplicationQuery).toHaveBeenLastCalledWith(
      application.id,
      interval(QUIET_INTERVAL),
    )
  })

  it('refreshes a list often while any applicant in it is queued', () => {
    apiMocks.useApplicationsQuery.mockReturnValue(
      queryResult([
        applicationListItem,
        { ...applicationListItem, runs: [{ ...run, status: 'queued' }] },
      ]),
    )
    const { result } = renderHook(() => useLiveApplications(programme.id, { skip: false }))
    expect(result.current.currentData).toHaveLength(2)
    expect(apiMocks.useApplicationsQuery).toHaveBeenLastCalledWith(programme.id, {
      pollingInterval: WORKING_INTERVAL,
      skipPollingIfUnfocused: true,
      refetchOnFocus: true,
      skip: false,
    })
  })
})
