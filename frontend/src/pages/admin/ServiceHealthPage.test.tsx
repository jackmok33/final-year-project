// @vitest-environment jsdom
/** Tests for ServiceHealthPage.tsx. */
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../../test/domSetup'
import { apiMocks, queryResult, resetPageMocks } from '../../test/pageMocks'
import { renderPage } from '../../test/renderPage'
import type { ServiceStatus } from '../../services/contracts'
import { ServiceHealthPage } from './ServiceHealthPage'

vi.mock('../../app/api', async () => (await import('../../test/pageMocks')).apiMocks)

const refetch = vi.fn()
const healthy: ServiceStatus = {
  model: 'available',
  worker: 'working',
  queue: { waiting: 2, running: 1, oldestWaitingSince: '2026-11-01T11:59:00Z' },
}
function show(status?: ServiceStatus, changes: object = {}) {
  apiMocks.useServiceStatusQuery.mockReturnValue({
    ...queryResult(status),
    isFetching: false,
    fulfilledTimeStamp: status && Date.parse('2026-11-01T12:00:00Z'),
    refetch,
    ...changes,
  })
  return renderPage(<ServiceHealthPage />, '/admin/health', '*')
}
beforeEach(() => {
  resetPageMocks()
  refetch.mockReset()
})

describe('ServiceHealthPage', () => {
  it('shows each service, the queue and when they were checked', async () => {
    show(healthy)
    expect(screen.getByRole('heading', { name: 'Service health', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Server and database')).toBeInTheDocument()
    expect(screen.getByText('Working', { exact: true })).toBeInTheDocument()
    expect(screen.getByText('2 waiting, 1 running')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(/^Last checked:/)).toHaveTextContent('1 Nov 2026')
    await userEvent.click(screen.getByRole('button', { name: 'Refresh status' }))
    expect(refetch).toHaveBeenCalledOnce()
  })

  it('explains a stopped worker and an unreachable model', () => {
    const { unmount } = show({ ...healthy, model: 'unavailable', worker: 'waiting for model' })
    expect(screen.getByRole('alert')).toHaveTextContent('Queued applicants will wait')
    expect(screen.getByText('Waiting for the AI model', { exact: true })).toBeInTheDocument()
    unmount()
    show({ ...healthy, worker: 'not responding' })
    expect(screen.getByRole('alert')).toHaveTextContent('Start the assessment worker.')
    expect(screen.getByText('Not responding', { exact: true })).toBeInTheDocument()
  })

  it('says when no model is connected', () => {
    show({
      model: 'not configured',
      worker: 'idle',
      queue: { waiting: 0, running: 0, oldestWaitingSince: null },
    })
    expect(screen.getByRole('alert')).toHaveTextContent('No AI model is connected')
    expect(screen.getByText('Not configured', { exact: true })).toBeInTheDocument()
  })

  it('replaces earlier results with a failed check', () => {
    show(healthy, { error: { data: 'Cannot reach the application backend.' } })
    expect(screen.getByRole('alert')).toHaveTextContent('Cannot reach the application backend.')
    expect(screen.queryByText('2 waiting, 1 running')).not.toBeInTheDocument()
  })

  it('shows progress while checking', () => {
    show(healthy, { isFetching: true })
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled()
    expect(screen.queryByText('Server and database')).not.toBeInTheDocument()
  })
})
