/** Redux store: UI preference/session slices plus the RTK Query middleware. */
import { configureStore, createSlice, type Middleware, type PayloadAction } from '@reduxjs/toolkit'
import { setupListeners } from '@reduxjs/toolkit/query'
import { admissionsApi } from './api'
import { backendSession, clearBackendSession } from '../services/http/backendSession'
function savedSession() {
  try {
    return backendSession()?.userId ?? null
  } catch {
    return null
  }
}
const session = createSlice({
  name: 'session',
  initialState: { userId: savedSession() },
  reducers: {
    signIn(state, action: PayloadAction<string>) {
      state.userId = action.payload
    },
    signOut(state) {
      state.userId = null
    },
  },
})
function savedWorkspaces(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem('ucl-backend-workspaces') ?? '{}')
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.values(value).every((id) => typeof id === 'string')
    )
      return value as Record<string, string>
  } catch {
    /* Fall back to the first assigned programme. */
  }
  return {}
}
function savedIntakes(): Record<string, Record<string, string>> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem('ucl-backend-intakes') ?? '{}')
    const record = (item: unknown): item is Record<string, unknown> =>
      !!item && typeof item === 'object' && !Array.isArray(item)
    if (
      record(value) &&
      Object.values(value).every(
        (years) => record(years) && Object.values(years).every((year) => typeof year === 'string'),
      )
    )
      return value as Record<string, Record<string, string>>
  } catch {
    /* Continue with the module's saved intake year. */
  }
  return {}
}
function savedNavigationCollapsed(): boolean {
  try {
    return sessionStorage.getItem('ucl-navigation-collapsed') === 'true'
  } catch {
    return false
  }
}
const ui = createSlice({
  name: 'ui',
  initialState: {
    navigationOpen: false,
    navigationCollapsed: savedNavigationCollapsed(),
    programmeByUser: savedWorkspaces(),
    intakeByUser: savedIntakes(),
  },
  reducers: {
    selectProgramme(
      state,
      action: PayloadAction<{ userId: string; programmeId: string; intakeYear?: string }>,
    ) {
      state.programmeByUser[action.payload.userId] = action.payload.programmeId
      if (action.payload.intakeYear) {
        state.intakeByUser[action.payload.userId] ??= {}
        state.intakeByUser[action.payload.userId][action.payload.programmeId] =
          action.payload.intakeYear
      }
    },
    setNavigationOpen(state, action: PayloadAction<boolean>) {
      state.navigationOpen = action.payload
    },
    setNavigationCollapsed(state, action: PayloadAction<boolean>) {
      state.navigationCollapsed = action.payload
    },
  },
})
export const { signIn, signOut } = session.actions
export const { setNavigationOpen, setNavigationCollapsed, selectProgramme } = ui.actions
const authLifecycle: Middleware = () => (next) => (action) => {
  if (signOut.match(action)) clearBackendSession()
  return next(action)
}
export const store = configureStore({
  reducer: {
    session: session.reducer,
    ui: ui.reducer,
    [admissionsApi.reducerPath]: admissionsApi.reducer,
  },
  middleware: (getDefault) => getDefault().concat(admissionsApi.middleware, authLifecycle),
})
store.subscribe(() => {
  try {
    sessionStorage.setItem(
      'ucl-backend-workspaces',
      JSON.stringify(store.getState().ui.programmeByUser),
    )
    sessionStorage.setItem('ucl-backend-intakes', JSON.stringify(store.getState().ui.intakeByUser))
    sessionStorage.setItem(
      'ucl-navigation-collapsed',
      String(store.getState().ui.navigationCollapsed),
    )
  } catch {
    /* Session still works in memory if browser session storage is unavailable. */
  }
})
setupListeners(store.dispatch)
export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
