/** useIdleSignOut(): signs out a screen left unattended. Open tabs share one activity time. */
import { useEffect, useEffectEvent } from 'react'

export const IDLE_LIMIT_MS = 30 * 60_000
const CHECK_MS = 15_000
const RECORD_MS = 5_000
const KEY = 'ucl-last-activity'
const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const

export function useIdleSignOut(onIdle: () => void) {
  const idle = useEffectEvent(onIdle)
  useEffect(() => {
    let last = 0
    function save(now: number) {
      last = now
      try {
        localStorage.setItem(KEY, String(now))
      } catch {
        /* This tab still tracks its own activity. */
      }
    }
    const expired = () => Date.now() - latest() >= IDLE_LIMIT_MS
    function record() {
      // A computer waking from sleep can report movement before the timer runs.
      if (expired()) idle()
      else if (Date.now() - last >= RECORD_MS) save(Date.now())
    }
    function latest() {
      try {
        return Math.max(last, Number(localStorage.getItem(KEY)) || 0)
      } catch {
        return last
      }
    }
    save(Date.now())
    for (const event of events) window.addEventListener(event, record, { passive: true })
    const timer = setInterval(() => {
      if (expired()) idle()
    }, CHECK_MS)
    return () => {
      clearInterval(timer)
      for (const event of events) window.removeEventListener(event, record)
    }
  }, [])
}
