/** Applicant queries that refresh by themselves: often while the AI is working, else rarely. */
import { useState } from 'react'
import { useApplicationQuery, useApplicationsQuery, useBatchesQuery } from '../app/api'
import { isAssessing } from '../domain/types'

export const WORKING_INTERVAL = 2_000
/** An uploaded batch can take hours, and a list costs the server more than one applicant. */
export const WORKING_LIST_INTERVAL = 5_000
/** Shows changes made in another tab without asking the server for the same data all day. */
export const QUIET_INTERVAL = 20_000

function useRefresh(workingInterval: number) {
  const [working, setWorking] = useState(false)
  return {
    options: {
      pollingInterval: working ? workingInterval : QUIET_INTERVAL,
      skipPollingIfUnfocused: true,
      refetchOnFocus: true,
    },
    update(next: boolean) {
      if (next !== working) setWorking(next)
    },
  }
}

export function useLiveApplication(id: string) {
  const refresh = useRefresh(WORKING_INTERVAL)
  const query = useApplicationQuery(id, refresh.options)
  refresh.update(Boolean(query.currentData && isAssessing(query.currentData.application)))
  return query
}

export function useLiveApplications(programmeId: string, { skip }: { skip: boolean }) {
  const refresh = useRefresh(WORKING_LIST_INTERVAL)
  const query = useApplicationsQuery(programmeId, { ...refresh.options, skip })
  refresh.update(Boolean(query.currentData?.some(isAssessing)))
  return query
}

export function useLiveBatches(
  scope: { programmeId: string; intakeYear: string },
  { skip }: { skip: boolean },
) {
  const refresh = useRefresh(WORKING_LIST_INTERVAL)
  const query = useBatchesQuery(scope, { ...refresh.options, skip })
  refresh.update(
    Boolean(query.currentData?.some(({ progress }) => progress.queued + progress.processing)),
  )
  return query
}
