// @vitest-environment jsdom
/** Tests for useIdleSignOut.ts. */
import '../test/domSetup'
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDLE_LIMIT_MS, useIdleSignOut } from './useIdleSignOut'

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})
describe('useIdleSignOut', () => {
  it('signs out only after the full time without activity, and stops when closed', () => {
    const idle = vi.fn()
    const view = renderHook(() => useIdleSignOut(idle))
    vi.advanceTimersByTime(IDLE_LIMIT_MS - 60_000)
    window.dispatchEvent(new Event('keydown'))
    vi.advanceTimersByTime(IDLE_LIMIT_MS - 60_000)
    expect(idle).not.toHaveBeenCalled()
    vi.advanceTimersByTime(60_000)
    expect(idle).toHaveBeenCalled()
    idle.mockClear()
    view.unmount()
    vi.advanceTimersByTime(IDLE_LIMIT_MS)
    expect(idle).not.toHaveBeenCalled()
  })
  it('counts activity in another tab and ignores an earlier visit', () => {
    localStorage.setItem('ucl-last-activity', '1')
    const idle = vi.fn()
    renderHook(() => useIdleSignOut(idle))
    vi.advanceTimersByTime(IDLE_LIMIT_MS - 1000)
    localStorage.setItem('ucl-last-activity', String(Date.now()))
    vi.advanceTimersByTime(60_000)
    expect(idle).not.toHaveBeenCalled()
  })
  it('does not let the first movement after sleep extend the session', () => {
    const idle = vi.fn()
    renderHook(() => useIdleSignOut(idle))
    vi.setSystemTime(Date.now() + IDLE_LIMIT_MS)
    window.dispatchEvent(new Event('pointermove'))
    expect(idle).toHaveBeenCalledOnce()
  })
  it('still works when browser storage is blocked', () => {
    for (const method of ['getItem', 'setItem'] as const)
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('blocked')
      })
    const idle = vi.fn()
    renderHook(() => useIdleSignOut(idle))
    vi.advanceTimersByTime(IDLE_LIMIT_MS)
    expect(idle).toHaveBeenCalled()
  })
})
