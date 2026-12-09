/** useWorkspace(): current account's workspace query plus the signed-in user. */
import { useMeQuery, useProgrammesQuery } from '../app/api'
import { useAppSelector } from './redux'
import { normalizeIntakeYear } from '../domain/intakes'

export function useWorkspace() {
  const { data: user } = useMeQuery()
  const { data, isLoading, isFetching, error } = useProgrammesQuery(undefined, {
    skip: !user?.roles.includes('tutor'),
  })
  const preferred = useAppSelector((s) => user && s.ui.programmeByUser[user.id])
  const programmes =
    data?.filter((p) => user?.roles.includes('tutor') && p.createdBy === user.id) ?? []
  const programme = programmes.find((p) => p.id === preferred) ?? programmes.at(0)
  const selectedYear = useAppSelector(
    (s) => user && programme && s.ui.intakeByUser[user.id]?.[programme.id],
  )
  const intakeYear = selectedYear?.trim()
    ? (normalizeIntakeYear(selectedYear) ?? selectedYear)
    : programme?.year
  return { user, programmes, programme, intakeYear, isLoading, isFetching, error }
}
