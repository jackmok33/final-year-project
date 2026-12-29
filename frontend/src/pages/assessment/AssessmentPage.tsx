/** Applicant review screen: AI recommendation, review flags, score breakdown and documents tabs. */
import AuditOutlined from '@ant-design/icons/AuditOutlined'
import BarChartOutlined from '@ant-design/icons/BarChartOutlined'
import BulbOutlined from '@ant-design/icons/BulbOutlined'
import FilePdfOutlined from '@ant-design/icons/FilePdfOutlined'
import FlagOutlined from '@ant-design/icons/FlagOutlined'
import ReloadOutlined from '@ant-design/icons/ReloadOutlined'
import { Alert, Box, Button, Stack, Typography } from '@mui/material'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useApplicationsQuery, useBatchQuery, useCommandMutation } from '../../app/api'
import {
  applicationPath,
  batchPath,
  intakePath,
  matchesRouteScope,
  PROGRAMMES_PATH,
} from '../../app/paths'
import { useWorkspace } from '../../hooks/useWorkspace'
import { ApplicantProfileCard } from '../../components/assessment/ApplicantProfileCard'
import { RecommendationSummary } from '../../components/assessment/RecommendationSummary'
import { ReviewFlags } from '../../components/assessment/ReviewFlags'
import { EnglishTestCheckCard } from '../../components/assessment/EnglishTestCheckCard'
import { SectionAssessments } from '../../components/assessment/SectionAssessments'
import { TutorCorrections } from '../../components/assessment/TutorCorrections'
import { RecommendationPanel } from '../../components/assessment/RecommendationPanel'
import { ErrorNotice, Loading, Page } from '../../components/shared/common'
import TabsCard from '../../mantis/components/TabsCard'
import {
  applicantEvidence,
  applicantProfile,
} from '../../services/presentation/applicantPresentation'
import { presentAssessment } from '../../services/presentation/assessmentNarrative'
import { programmeIntakeLabel } from '../../domain/programmeDisplay'
import { applicationIntakeYear, normalizeIntakeYear } from '../../domain/intakes'
import {
  isAssessmentReady,
  latestDecision,
  latestRun,
  type Application,
  type Rubric,
  type SectionKey,
} from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import { useLiveApplication } from '../../hooks/useLiveQuery'
import { EvidencePage } from './EvidencePage'
import { DecisionPage } from './DecisionPage'
import { CorrectionPage } from './CorrectionPage'

export function AssessmentPage() {
  const { id = '' } = useParams()
  const { currentData: data, error } = useLiveApplication(id)
  if (!data) return error ? <ErrorNotice error={error} /> : <Loading />
  return (
    <AssessmentReview
      key={data.application.id}
      app={data.application}
      rubrics={data.rubrics}
      queryError={error}
    />
  )
}

function AssessmentReview({
  app,
  rubrics,
  queryError,
}: {
  app: Application
  rubrics: Rubric[]
  queryError?: unknown
}) {
  const content = useContent('assessmentPage')
  const { programmes, isLoading: workspaceLoading, error: workspaceError } = useWorkspace()
  const routeParams = useParams()
  const programme = programmes.find((p) => p.id === app.programmeId)
  const applications = useApplicationsQuery(app.programmeId)
  const batchQuery = useBatchQuery(app.batchId ?? '', { skip: !app.batchId })
  const batch = app.batchId && !batchQuery.error ? batchQuery.currentData : undefined
  const [command, mutation] = useCommandMutation()
  const [checkEnglish, englishMutation] = useCommandMutation()
  const [params] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const latest = latestRun(app)
  const run = app.runs.find((r) => r.id === params.get('run')) ?? latest
  const historic = run !== latest
  const displayRun =
    run && !historic
      ? presentAssessment(
          app,
          run,
          rubrics.find((rubric) => rubric.id === run.rubricId),
        )
      : run
  const busy = ['queued', 'running'].includes(latest?.status ?? '')
  const assessed = isAssessmentReady(run)
  const canCorrect = Boolean(assessed && !historic && !busy)
  const correctionOpen =
    location.pathname.endsWith('/correct') || params.get('correction') === 'edit'
  const decisionOpen =
    location.pathname.endsWith('/decision') ||
    params.get('tab') === 'decision' ||
    params.get('decision') === 'record'
  const tab = location.pathname.endsWith('/evidence')
    ? 'documents'
    : (params.get('tab') ?? (location.pathname.endsWith('/correct') ? 'flags' : 'recommendation'))
  const validTab = ['recommendation', 'flags', 'scores', 'documents'].includes(tab)
    ? tab
    : 'recommendation'
  const profile = applicantProfile(app)
  const intakeYear = programme ? applicationIntakeYear(app, programme) : (app.intakeYear ?? '')
  const scope = { programmeId: app.programmeId, intakeYear, batchId: app.batchId }
  const basePath = applicationPath({ ...scope, applicationId: app.id })
  const englishCheck = app.englishTestCheck
  const englishSource = englishCheck
    ? `${basePath}/evidence?${new URLSearchParams({
        document: englishCheck.documentId,
        page: String(englishCheck.page),
      })}`
    : undefined
  const contextPath = location.pathname.endsWith('/evidence') ? `${basePath}/evidence` : basePath
  const ordinal = Math.max(
    1,
    (applications.currentData
      ?.filter(
        (a) =>
          a.batchId === app.batchId &&
          (!programme || applicationIntakeYear(a, programme) === intakeYear),
      )
      .findIndex((a) => a.id === app.id) ?? 0) + 1,
  )
  const heading = content.applicantHeading(ordinal, profile.name, profile.studentId)
  if (routeParams.programmeId && (workspaceLoading || (app.batchId && batchQuery.isLoading)))
    return <Loading />
  if (
    !matchesRouteScope(routeParams, scope) ||
    (routeParams.id !== undefined && routeParams.id !== app.id) ||
    (routeParams.programmeId && (!programme || workspaceError || (app.batchId && !batch))) ||
    (batch &&
      (batch.id !== app.batchId ||
        batch.programmeId !== app.programmeId ||
        (normalizeIntakeYear(batch.intakeYear) ?? batch.intakeYear) !== intakeYear))
  )
    return <ErrorNotice error={content.applicationUnavailable} />
  const breadcrumbs = [
    { title: content.programme, to: PROGRAMMES_PATH },
    ...(programme
      ? [{ title: programmeIntakeLabel(programme, intakeYear), to: intakePath(scope) }]
      : []),
    ...(batch?.sequence
      ? [
          {
            title: content.batchName(batch.sequence),
            to: batchPath({ ...scope, batchId: batch.id }),
          },
        ]
      : []),
    { title: heading, to: basePath },
  ]
  function selectTab(next: string) {
    const query = new URLSearchParams(params)
    query.delete('correction')
    query.delete('section')
    query.delete('decision')
    if (historic && run) query.set('run', run.id)
    if (next === 'documents') {
      query.delete('tab')
      navigate(`${basePath}/evidence${query.size ? `?${query}` : ''}`)
    } else {
      query.set('tab', next)
      navigate(`${basePath}?${query}`)
    }
  }
  function openCorrection(section?: SectionKey) {
    const query = new URLSearchParams(params)
    query.set('correction', 'edit')
    if (section) query.set('section', section)
    else query.delete('section')
    navigate(`${contextPath}?${query}`)
  }
  function closeCorrection(saved = false) {
    const query = new URLSearchParams(params)
    query.delete('correction')
    query.delete('section')
    if (saved) query.delete('run')
    const legacyPath = location.pathname.endsWith('/correct')
    if (legacyPath && !query.has('tab')) query.set('tab', 'flags')
    navigate(`${contextPath}${query.size ? `?${query}` : ''}`, { replace: true })
  }
  function openDecision() {
    const query = new URLSearchParams(params)
    query.set('decision', 'record')
    navigate(`${contextPath}?${query}`)
  }
  function closeDecision() {
    const query = new URLSearchParams(params)
    query.delete('decision')
    if (query.get('tab') === 'decision') query.delete('tab')
    navigate(`${contextPath}${query.size ? `?${query}` : ''}`, { replace: true })
  }
  function evaluate() {
    if (mutation.isLoading || busy || historic) return
    if (params.has('run')) {
      const query = new URLSearchParams(params)
      query.delete('run')
      navigate(`${contextPath}${query.size ? `?${query}` : ''}`, { replace: true })
    }
    void command({ op: 'evaluate', id: app.id })
  }
  return (
    <Page title={heading} breadcrumbs={breadcrumbs}>
      <ErrorNotice error={queryError ?? mutation.error} />
      {busy && (
        <Alert severity="info" role="status">
          {content.processingMessage(latest?.status)}
        </Alert>
      )}
      {historic && (
        <Alert
          severity="info"
          action={
            <Button
              onClick={() => {
                navigate(basePath)
              }}
            >
              {content.showLatest}
            </Button>
          }
        >
          {content.historicRunNotice}
        </Alert>
      )}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: '300px minmax(0,1fr)' },
          gap: { xs: 2, md: 2.75 },
          alignItems: 'start',
        }}
      >
        <ApplicantProfileCard
          applicationId={app.id}
          name={profile.name}
          studentId={profile.studentId}
          university={profile.university}
          submittedAt={app.submittedAt}
          documentCount={app.documentIds.length}
        >
          {run ? (
            <RecommendationSummary
              run={run}
              decision={
                historic ? app.decisions.findLast((d) => d.runId === run.id) : latestDecision(app)
              }
              actions={
                <Stack sx={{ gap: 1.25 }}>
                  <Button
                    fullWidth
                    variant="contained"
                    color="success"
                    startIcon={<AuditOutlined aria-hidden="true" />}
                    onClick={openDecision}
                    disabled={!assessed || busy || historic || mutation.isLoading}
                  >
                    {content.decision}
                  </Button>
                  <Button
                    fullWidth
                    variant="outlined"
                    startIcon={<ReloadOutlined aria-hidden="true" />}
                    onClick={evaluate}
                    disabled={mutation.isLoading || busy || historic}
                  >
                    {content.reEvaluate}
                  </Button>
                </Stack>
              }
            />
          ) : (
            <Stack spacing={2} sx={{ alignItems: 'center' }}>
              <Typography>{content.readyForReview}</Typography>
              <Button
                fullWidth
                variant="contained"
                onClick={evaluate}
                disabled={mutation.isLoading}
              >
                {content.requestEvaluation}
              </Button>
            </Stack>
          )}
        </ApplicantProfileCard>
        <TabsCard
          value={validTab}
          onChange={selectTab}
          label={content.reviewTabs}
          minHeight={560}
          tabs={[
            {
              value: 'recommendation',
              label: content.aiRecommendation,
              icon: <BulbOutlined aria-hidden="true" />,
              content: (
                <RecommendationPanel
                  run={assessed ? displayRun : undefined}
                  groups={run ? applicantEvidence(app, run) : []}
                  englishResult={
                    !historic && englishCheck?.status === 'completed'
                      ? (englishCheck.result ?? undefined)
                      : undefined
                  }
                />
              ),
            },
            {
              value: 'flags',
              label: content.reviewFlags,
              icon: <FlagOutlined aria-hidden="true" />,
              content: (
                <Stack spacing={2.75}>
                  {run ? (
                    <ReviewFlags run={run} canCorrect={canCorrect} onCorrect={openCorrection} />
                  ) : englishCheck === undefined ? (
                    <Alert role="status" severity="info">
                      {content.noFlags}
                    </Alert>
                  ) : null}
                  {!historic && <TutorCorrections corrections={app.corrections} />}
                  {!historic && englishCheck !== undefined && (
                    <>
                      {englishMutation.error && <ErrorNotice error={englishMutation.error} />}
                      <EnglishTestCheckCard
                        check={englishCheck}
                        submitting={englishMutation.isLoading}
                        sourcePath={englishSource}
                        onRun={() => {
                          void checkEnglish({ op: 'checkEnglishTest', id: app.id })
                        }}
                      />
                    </>
                  )}
                </Stack>
              ),
            },
            {
              value: 'scores',
              label: content.scoreBreakdown,
              icon: <BarChartOutlined aria-hidden="true" />,
              content:
                assessed && run ? (
                  <SectionAssessments run={displayRun ?? run} />
                ) : (
                  <Alert role="status" severity="info">
                    {content.noEvidence}
                  </Alert>
                ),
            },
            {
              value: 'documents',
              label: content.documents,
              icon: <FilePdfOutlined aria-hidden="true" />,
              content: <EvidencePage />,
            },
          ]}
        />
      </Box>
      {correctionOpen && (
        <CorrectionPage
          onClose={() => closeCorrection()}
          onSaved={() => closeCorrection(true)}
          readOnly={historic}
        />
      )}
      {decisionOpen && <DecisionPage onClose={closeDecision} readOnly={historic} />}
    </Page>
  )
}
