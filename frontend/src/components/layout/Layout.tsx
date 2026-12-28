/** Authenticated app shell: sidebar, header, account menu and the routed page outlet. */
import TeamOutlined from '@ant-design/icons/TeamOutlined'
import HeartOutlined from '@ant-design/icons/HeartOutlined'
import DashboardOutlined from '@ant-design/icons/DashboardOutlined'
import { Alert, Box, Container, Drawer, Snackbar, Toolbar } from '@mui/material'
import { useEffect, useState } from 'react'
import { Outlet, useLocation, useMatch, useSearchParams } from 'react-router-dom'
import {
  PROGRAMMES_PATH,
  intakePath,
  intakeYearFromSegment,
  matchesRouteScope,
} from '../../app/paths'
import {
  admissionsApi,
  useApplicationQuery,
  useBatchQuery,
  useProgrammeIntakesQuery,
} from '../../app/api'
import { headerHeight, miniSidebarWidth, sidebarWidth } from '../../app/theme'
import {
  selectProgramme,
  setNavigationCollapsed,
  setNavigationOpen,
  signOut,
} from '../../app/store'
import { useAppDispatch, useAppSelector } from '../../hooks/redux'
import { useWorkspace } from '../../hooks/useWorkspace'
import {
  compactIntakeYear,
  programmeIntakeLabel,
  programmeName,
} from '../../domain/programmeDisplay'
import { intakeYears, normalizeIntakeYear, applicationIntakeYear } from '../../domain/intakes'
import { useContent } from '../../hooks/useContent'
import { useIdleSignOut } from '../../hooks/useIdleSignOut'
import { usePasswordChange } from '../../hooks/usePasswordChange'
import { signOutAccount } from '../../services/http/account'
import Footer from '../../mantis/layout/Footer'
import MiniDrawerStyled from '../../mantis/layout/MiniDrawerStyled'
import CustomizedDialog from '../../mantis/components/CustomizedDialog'
import { ChangePasswordForm } from '../auth/ChangePasswordForm'
import { WorkspaceHeader } from './WorkspaceHeader'
import {
  WorkspaceNavigation,
  type NavigationItem,
  type NavigationProgramme,
} from './WorkspaceNavigation'

export function Layout() {
  const content = useContent('layout')
  const { user, programme, programmes, intakeYear } = useWorkspace()
  const location = useLocation()
  const [params] = useSearchParams()
  const [accountAnchor, setAccountAnchor] = useState<HTMLElement | null>(null)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [notice, setNotice] = useState<{ severity: 'success' | 'error'; text: string }>()
  const password = usePasswordChange(() => {
    setPasswordOpen(false)
    setNotice({ severity: 'success', text: content.passwordChanged })
  })
  const { data: programmeIntakes } = useProgrammeIntakesQuery(undefined, {
    skip: !user?.roles.includes('tutor'),
  })
  const dispatch = useAppDispatch()
  const open = useAppSelector((s) => s.ui.navigationOpen)
  const sidebarOpen = !useAppSelector((s) => s.ui.navigationCollapsed)
  const intakeRoute = useMatch('/programmes/:programmeId/intakes/:intake/*')
  const nestedBatch = useMatch('/programmes/:programmeId/intakes/:intake/batches/:batchId/*')
  const legacyBatch = useMatch('/batches/:batchId')
  const batchedApplication = useMatch(
    '/programmes/:programmeId/intakes/:intake/batches/:batchId/applications/:id/*',
  )
  const intakeApplication = useMatch('/programmes/:programmeId/intakes/:intake/applications/:id/*')
  const legacyApplication = useMatch('/applications/:id/*')
  const applicationId =
    batchedApplication?.params.id ?? intakeApplication?.params.id ?? legacyApplication?.params.id
  const { currentData: applicationData } = useApplicationQuery(applicationId ?? '', {
    skip: !applicationId || applicationId === 'new',
  })
  const applicationProgramme =
    applicationId && applicationId !== 'new'
      ? programmes.find((p) => p.id === applicationData?.application.programmeId)
      : undefined
  const applicationProgrammeId = applicationProgramme?.id
  const applicationYear =
    applicationData && applicationProgramme
      ? applicationIntakeYear(applicationData.application, applicationProgramme)
      : undefined
  const userId = user?.id
  const batchId =
    nestedBatch?.params.batchId ??
    legacyBatch?.params.batchId ??
    (location.pathname === '/applications/new' ? (params.get('batch') ?? undefined) : undefined)
  const { currentData: batch } = useBatchQuery(batchId ?? '', { skip: !batchId })
  const batchProgramme = programmes.find((p) => p.id === batch?.programmeId)
  const routeProgramme = programmes.find(
    (p) => p.id === (intakeRoute?.params.programmeId ?? params.get('programme')),
  )
  const routeYear = intakeRoute
    ? intakeYearFromSegment(intakeRoute.params.intake)
    : params.get('intake')
  const validRouteYear =
    routeProgramme &&
    routeYear &&
    (normalizeIntakeYear(routeYear) ??
      (routeYear === routeProgramme.year ||
      programmeIntakes
        ?.find((row) => row.programmeId === routeProgramme.id)
        ?.years.includes(routeYear)
        ? routeYear
        : undefined))
  const routeParams = { ...intakeRoute?.params, ...nestedBatch?.params }
  const ancestryValid =
    applicationData && applicationId !== 'new' && applicationProgramme
      ? matchesRouteScope(routeParams, {
          programmeId: applicationProgramme.id,
          intakeYear: applicationYear!,
          batchId: applicationData.application.batchId,
        })
      : batch
        ? matchesRouteScope(routeParams, {
            programmeId: batch.programmeId,
            intakeYear: batch.intakeYear,
            batchId: batch.id,
          })
        : true
  const validRouteContext = !intakeRoute || Boolean(routeProgramme && validRouteYear)
  const recordProgrammeId = applicationProgrammeId ?? batchProgramme?.id ?? routeProgramme?.id
  const recordYear = applicationYear ?? batch?.intakeYear ?? validRouteYear ?? routeProgramme?.year
  useEffect(() => {
    if (userId && recordProgrammeId && recordYear && ancestryValid && validRouteContext)
      dispatch(
        selectProgramme({
          userId,
          programmeId: recordProgrammeId,
          intakeYear: recordYear,
        }),
      )
  }, [recordProgrammeId, recordYear, userId, dispatch, ancestryValid, validRouteContext])
  const isAdmin = location.pathname.startsWith('/admin')
  const currentProgramme =
    location.pathname === PROGRAMMES_PATH ||
    location.pathname === '/modules' ||
    !ancestryValid ||
    !validRouteContext
      ? undefined
      : (routeProgramme ?? programme)
  const selectedYear =
    normalizeIntakeYear(recordYear ?? intakeYear ?? programme?.year ?? '') ??
    recordYear ??
    intakeYear
  const adminItems: NavigationItem[] = [
    {
      id: '/admin/users',
      label: content.usersAccess,
      path: '/admin/users',
      icon: <TeamOutlined aria-hidden="true" />,
      selected: location.pathname === '/admin/users',
    },
    {
      id: '/admin/health',
      label: content.serviceHealth,
      path: '/admin/health',
      icon: <HeartOutlined aria-hidden="true" />,
      selected: location.pathname === '/admin/health',
    },
  ]
  const tutorItems: NavigationItem[] = [
    {
      id: PROGRAMMES_PATH,
      label: content.dashboard,
      path: PROGRAMMES_PATH,
      icon: <DashboardOutlined aria-hidden="true" />,
      selected: location.pathname === PROGRAMMES_PATH,
    },
  ]
  const navigationProgrammes: NavigationProgramme[] = isAdmin
    ? []
    : programmes.map((item) => {
        const years =
          programmeIntakes?.find((row) => row.programmeId === item.id)?.years ??
          intakeYears(item, [])
        const label = programmeName(item)
        return {
          id: item.id,
          label,
          caption: label === item.name ? undefined : item.name,
          intakes: years.map((year) => ({
            id: item.id + ':' + year,
            label: programmeIntakeLabel(item, year),
            year: compactIntakeYear(year),
            path: intakePath({ programmeId: item.id, intakeYear: year }),
            selected: currentProgramme?.id === item.id && selectedYear === year,
          })),
        }
      })
  function closeNavigation() {
    dispatch(setNavigationOpen(false))
  }
  function leave() {
    dispatch(signOut())
    dispatch(admissionsApi.util.resetApiState())
  }
  async function logout() {
    setAccountAnchor(null)
    closeNavigation()
    try {
      await signOutAccount()
      leave()
    } catch {
      setNotice({ severity: 'error', text: content.signOutFailed })
    }
  }
  // Hide the records even if the server cannot be reached; it also ends unused sessions itself.
  useIdleSignOut(
    () =>
      void signOutAccount()
        .catch(() => undefined)
        .finally(leave),
  )
  function closePassword() {
    setPasswordOpen(false)
    password.reset()
  }
  const navigation = (drawerOpen: boolean) => (
    <WorkspaceNavigation
      admin={isAdmin}
      items={isAdmin ? adminItems : tutorItems}
      programmes={navigationProgrammes}
      user={user}
      drawerOpen={drawerOpen}
      onNavigate={closeNavigation}
    />
  )
  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <a className="skip-link" href="#main-content">
        {content.skipToMainContent}
      </a>
      <Box
        sx={{
          width: { md: sidebarOpen ? sidebarWidth : miniSidebarWidth },
          flexShrink: { md: 0 },
          transition: 'width 0.2s',
        }}
      >
        <MiniDrawerStyled
          open={sidebarOpen}
          variant="permanent"
          sx={{
            display: { xs: 'none', md: 'block' },
          }}
        >
          {navigation(sidebarOpen)}
        </MiniDrawerStyled>
        <Drawer
          variant="temporary"
          slotProps={{ paper: { 'aria-label': content.workspaceNavigation } }}
          open={open}
          onClose={closeNavigation}
          sx={{ display: { md: 'none' }, '& .MuiDrawer-paper': { width: sidebarWidth } }}
        >
          {navigation(true)}
        </Drawer>
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <WorkspaceHeader
          user={user}
          admin={isAdmin}
          accountAnchor={accountAnchor}
          onOpenAccount={setAccountAnchor}
          onCloseAccount={() => setAccountAnchor(null)}
          onOpenNavigation={() => dispatch(setNavigationOpen(true))}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => dispatch(setNavigationCollapsed(sidebarOpen))}
          onChangePassword={() => {
            setAccountAnchor(null)
            setPasswordOpen(true)
          }}
          onSignOut={() => void logout()}
        />
        <Toolbar aria-hidden="true" sx={{ minHeight: `${headerHeight}px !important` }} />
        <Container
          maxWidth="xl"
          sx={{
            px: { xs: 2, sm: 3 },
            py: { xs: 2, sm: 3 },
            minHeight: `calc(100vh - ${headerHeight}px)`,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <Box component="main" id="main-content" tabIndex={-1} sx={{ minWidth: 0 }}>
            <Outlet
              key={
                location.pathname === '/applications/new'
                  ? `${programme?.id}:${intakeYear}:${params.get('batch') ?? ''}`
                  : undefined
              }
            />
          </Box>
          <Footer copyright={content.copyright} note={content.footerNote} />
        </Container>
      </Box>
      <CustomizedDialog
        open={passwordOpen}
        title={content.changePassword}
        closeLabel={content.closePassword}
        onClose={closePassword}
        busy={password.form.saving}
      >
        <ChangePasswordForm {...password.form} onCancel={closePassword} />
      </CustomizedDialog>
      <Snackbar
        open={!!notice}
        autoHideDuration={8000}
        onClose={(_event, reason) => reason !== 'clickaway' && setNotice(undefined)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={notice?.severity} variant="filled" onClose={() => setNotice(undefined)}>
          {notice?.text}
        </Alert>
      </Snackbar>
    </Box>
  )
}
