/** Applicant queries that refresh by themselves: often while the AI is working, else rarely. */
import { useState } from 'react'
import { useApplicationQuery, useApplicationsQuery } from '../app/api'
import { isAssessing } from '../domain/types'

export const WORKING_INTERVAL = 2_000
/** Shows changes made in another tab without asking the server for the same data all day. */
export const QUIET_INTERVAL = 20_000

function useRefresh() {
  const [working, setWorking] = useState(false)
  return {
    options: {
      pollingInterval: working ? WORKING_INTERVAL : QUIET_INTERVAL,
      skipPollingIfUnfocused: true,
      refetchOnFocus: true,
    },
    update(next: boolean) {
      if (next !== working) setWorking(next)
    },
  }
}

export function useLiveApplication(id: string) {
  const refresh = useRefresh()
  const query = useApplicationQuery(id, refresh.options)
  refresh.update(Boolean(query.currentData && isAssessing(query.currentData.application)))
  return query
}

export function useLiveApplications(programmeId: string, { skip }: { skip: boolean }) {
  const refresh = useRefresh()
  const query = useApplicationsQuery(programmeId, { ...refresh.options, skip })
  refresh.update(Boolean(query.currentData?.some(isAssessing)))
  return query
}
