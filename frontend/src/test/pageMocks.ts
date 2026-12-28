/** Shared vi mocks for RTK Query hooks, workspace and Redux used by page tests. */
import { vi } from 'vitest'
import {
  applicationListItem,
  detail,
  otherProgramme,
  programme,
  rubric,
  tutor,
  administrator,
} from './fixtures'
import type { RootState } from '../app/store'
import type { CommandResult } from '../services/contracts'

export const queryResult = (data?: unknown) => ({
  data,
  currentData: data,
  isLoading: false,
  error: undefined as unknown,
})
export const unwrap = vi.fn<() => Promise<CommandResult>>()
export const command = vi.fn(() => ({ unwrap }))
export const mutation = { isLoading: false, error: undefined as unknown, reset: vi.fn() }
export const apiMocks = {
  admissionsApi: { util: { resetApiState: () => ({ type: 'api/reset' }) } },
  useAccountsQuery: vi.fn(),
  useMeQuery: vi.fn(),
  useApplicationsQuery: vi.fn(),
  useBatchesQuery: vi.fn(),
  useBatchQuery: vi.fn(),
  useApplicationQuery: vi.fn(),
  useProgrammesQuery: vi.fn(),
  useProgrammeIntakesQuery: vi.fn(),
  useRubricsQuery: vi.fn(),
  useUsersQuery: vi.fn(),
  useBackendHealthQuery: vi.fn(),
  useCommandMutation: vi.fn(() => [command, mutation]),
}
export const workspaceMock = vi.fn()
export const dispatch = vi.fn()
export const state = {
  session: { userId: 'tutor-a' as string | null, mustChangePassword: false },
  ui: {
    navigationOpen: false,
    navigationCollapsed: false,
    programmeByUser: {} as Record<string, string>,
    intakeByUser: {} as Record<string, Record<string, string>>,
  },
}
export const reduxMocks = {
  useAppDispatch: () => dispatch,
  useAppSelector: (select: (s: RootState) => unknown) => select(state as RootState),
}
export const storeMocks = {
  signIn: (payload: unknown) => ({ type: 'session/signIn', payload }),
  signOut: () => ({ type: 'session/signOut' }),
  selectProgramme: (payload: unknown) => ({ type: 'ui/selectProgramme', payload }),
  setNavigationCollapsed: (payload: boolean) => ({ type: 'ui/setNavigationCollapsed', payload }),
  setNavigationOpen: (payload: boolean) => ({ type: 'ui/setNavigationOpen', payload }),
}
export function resetPageMocks() {
  vi.clearAllMocks()
  unwrap.mockReset().mockResolvedValue({ id: 'APP-CREATED' })
  mutation.isLoading = false
  mutation.error = undefined
  apiMocks.useAccountsQuery.mockReturnValue(queryResult([tutor, administrator]))
  apiMocks.useMeQuery.mockReturnValue(queryResult(tutor))
  apiMocks.useApplicationsQuery.mockReturnValue(queryResult([applicationListItem]))
  apiMocks.useBatchesQuery.mockReturnValue(queryResult([]))
  apiMocks.useBatchQuery.mockReturnValue(queryResult())
  apiMocks.useApplicationQuery.mockReturnValue(queryResult(structuredClone(detail)))
  apiMocks.useProgrammeIntakesQuery.mockReturnValue(queryResult([]))
  apiMocks.useProgrammesQuery.mockReturnValue(queryResult([programme, otherProgramme]))
  apiMocks.useRubricsQuery.mockReturnValue(queryResult({ rubrics: [rubric], activeId: rubric.id }))
  apiMocks.useUsersQuery.mockReturnValue(queryResult([tutor, administrator]))
  apiMocks.useBackendHealthQuery.mockReturnValue({
    ...queryResult({ state: 'not-configured', checkedAt: '2026-11-01T12:00:00Z' }),
    isFetching: false,
    refetch: vi.fn(),
  })
  workspaceMock.mockReturnValue({
    user: tutor,
    programme,
    intakeYear: programme.year,
    programmes: [programme, otherProgramme],
    isLoading: false,
    error: undefined,
  })
  state.session.userId = tutor.id
  state.session.mustChangePassword = false
  state.ui.navigationOpen = false
  state.ui.navigationCollapsed = false
  state.ui.programmeByUser = {}
  state.ui.intakeByUser = {}
}
