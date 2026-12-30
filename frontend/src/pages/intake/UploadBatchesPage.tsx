/** Intake workspace: Batches / Admission criteria / Analytics tabs, ZIP upload and export. */
import { CriteriaPage } from './CriteriaPage'
import TabsCard from '../../mantis/components/TabsCard'
import { programmeIntakeLabel } from '../../domain/programmeDisplay'
import BarChartOutlined from '@ant-design/icons/BarChartOutlined'
import DownloadOutlined from '@ant-design/icons/DownloadOutlined'
import FolderOpenOutlined from '@ant-design/icons/FolderOpenOutlined'
import SlidersOutlined from '@ant-design/icons/SlidersOutlined'
import { Alert, Box, Button, Stack } from '@mui/material'
import { lazy, Suspense, useState } from 'react'
import { useNavigate, useSearchParams, useLocation, useParams } from 'react-router-dom'
import { PROGRAMMES_PATH, batchPath, intakePath, intakeYearFromSegment } from '../../app/paths'
import { useCommandMutation, useRubricsQuery } from '../../app/api'
import { useWorkspace } from '../../hooks/useWorkspace'
import { BatchList } from '../../components/batches/BatchList'
import { ZipUploadPanel } from '../../components/batches/ZipUploadPanel'
import { ErrorNotice, Loading, Page } from '../../components/shared/common'
import { ApplicationSummaryCards } from '../../components/shared/ApplicationSummaryCards'
import { applicationIntakeYear, intakeYears, normalizeIntakeYear } from '../../domain/intakes'
import {
  applicantReadiness,
  aiRecommendation,
  assessmentScore,
  currentDecision,
  decisionOutcome,
  latestRun,
} from '../../domain/types'
import { csvCell } from '../../domain/rules'
import { downloadBlob } from '../../components/shared/files'
import { useContent } from '../../hooks/useContent'
import { useLiveApplications, useLiveBatches } from '../../hooks/useLiveQuery'
import { usePagination } from '../../hooks/usePagination'
import { useIsMounted } from '../../hooks/useIsMounted'
import { summarizeApplications } from '../../domain/applicationSummary'
import { releaseArchive, stageArchive } from '../../services/files/fileStaging'

// The chart library is large, so it loads only when Analytics is opened.
const CourseAnalytics = lazy(() =>
  import('../../components/batches/CourseAnalytics').then(
    (m) => ({ default: m.CourseAnalytics }),
    // A failed download must not take the rest of the page, or a selected ZIP, with it.
    () => ({ default: AnalyticsUnavailable }),
  ),
)

function AnalyticsUnavailable() {
  return <ErrorNotice error={useContent('uploadBatchesPage').analyticsUnavailable} />
}

export function UploadBatchesPage() {
  const source = useWorkspace()
  const route = useParams()
  const [params] = useSearchParams()
  const requested = route.programmeId ?? params.get('programme')
  const programme = requested ? source.programmes.find((p) => p.id === requested) : source.programme
  const workspace = {
    ...source,
    programme,
    intakeYear:
      intakeYearFromSegment(route.intake) ??
      (requested ? (params.get('intake') ?? programme?.year) : source.intakeYear),
  }
  return (
    <BatchUploadController
      key={`${workspace.programme?.id}:${workspace.intakeYear}`}
      workspace={workspace}
    />
  )
}

function BatchUploadController({ workspace }: { workspace: ReturnType<typeof useWorkspace> }) {
  const content = useContent('uploadBatchesPage')
  const route = useParams()
  const location = useLocation()
  const [tabParams] = useSearchParams()
  const requestedTab = location.pathname === '/criteria' ? 'criteria' : tabParams.get('tab')
  const tab = requestedTab === 'criteria' || requestedTab === 'analytics' ? requestedTab : 'batches'
  const { programme, intakeYear, isLoading, error } = workspace
  const year = intakeYear ?? programme?.year ?? ''
  const batches = useLiveBatches(
    { programmeId: programme?.id ?? '', intakeYear: year },
    { skip: !programme },
  )
  const pagination = usePagination(batches.currentData?.length ?? 0, 10)
  const applications = useLiveApplications(programme?.id ?? '', { skip: !programme })
  const criteria = useRubricsQuery(programme?.id ?? '', { skip: !programme })
  const [file, setFile] = useState<File>()
  const [uploadError, setUploadError] = useState<unknown>()
  const [command, { isLoading: busy }] = useCommandMutation()
  const navigate = useNavigate()
  const isMounted = useIsMounted()
  async function importBatch() {
    if (!file || !programme || busy) return
    const archiveId = stageArchive(file)
    setUploadError(undefined)
    try {
      const { id } = await command({
        op: 'importBatch',
        programmeId: programme.id,
        intakeYear: year,
        archiveId,
      }).unwrap()
      if (isMounted() && id)
        navigate(batchPath({ programmeId: programme.id, intakeYear: year, batchId: id }))
    } catch (error) {
      if (isMounted()) setUploadError(error || content.importError)
    } finally {
      releaseArchive(archiveId)
    }
  }
  if (isLoading) return <Loading />
  if (error) return <ErrorNotice error={error} />
  if (!programme)
    return workspace.isFetching ? (
      <Loading />
    ) : route.programmeId ? (
      <ErrorNotice error={content.scopeUnavailable} />
    ) : (
      <Alert severity="info">{content.noWorkspace}</Alert>
    )
  if (route.intake !== undefined && intakeYearFromSegment(route.intake) === undefined)
    return <ErrorNotice error={content.scopeUnavailable} />
  const currentYear = normalizeIntakeYear(year) ?? year
  if (
    !normalizeIntakeYear(currentYear) &&
    !intakeYears(programme, applications.currentData ?? []).includes(currentYear)
  ) {
    if (applications.isLoading || applications.isFetching) return <Loading />
    return <ErrorNotice error={content.scopeUnavailable} />
  }
  const courseApplications = applications.currentData?.filter(
    (application) => application.programmeId === programme.id,
  )
  const intakeApplications = courseApplications?.filter(
    (application) => applicationIntakeYear(application, programme) === currentYear,
  )
  const summary = summarizeApplications(intakeApplications ?? [])
  const sortedBatches = [...(batches.currentData ?? [])].sort((a, b) => b.sequence - a.sequence)
  const pagedBatches = sortedBatches.slice(pagination.startIndex, pagination.endIndex)
  function exportCsv() {
    if (
      !programme ||
      !courseApplications?.length ||
      applications.error ||
      criteria.error ||
      !criteria.currentData
    )
      return
    const rows: unknown[][] = [
      [
        content.application,
        content.candidate,
        content.programme,
        content.intakeYear,
        content.state,
        content.overallScore,
        content.recommendation,
        content.tutorDecision,
        content.criteriaVersion,
      ],
    ]
    courseApplications.forEach((a) => {
      const run = latestRun(a)
      rows.push([
        a.id,
        a.candidate,
        programme.code,
        applicationIntakeYear(a, programme),
        content.readinessLabels[applicantReadiness(a.documentTypes)],
        assessmentScore(a),
        aiRecommendation(run),
        decisionOutcome(currentDecision(a)?.outcome),
        criteria.currentData?.rubrics.find((r) => r.id === run?.rubricId)?.version,
      ])
    })
    downloadBlob(
      new Blob(['\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
      content.exportFilename,
    )
  }
  return (
    <Page
      title={programmeIntakeLabel(programme, year)}
      breadcrumbs={[
        { title: content.programmes, to: PROGRAMMES_PATH },
        {
          title: programmeIntakeLabel(programme, year),
          to: intakePath({ programmeId: programme.id, intakeYear: year }),
        },
      ]}
      actions={
        <Button
          variant="outlined"
          startIcon={<DownloadOutlined aria-hidden="true" />}
          onClick={exportCsv}
          disabled={
            !courseApplications?.length ||
            applications.isFetching ||
            !!applications.error ||
            !criteria.currentData ||
            criteria.isFetching ||
            !!criteria.error
          }
        >
          {content.export}
        </Button>
      }
    >
      <ErrorNotice error={criteria.error} />
      <TabsCard
        value={tab}
        onChange={(next) =>
          navigate(
            `${intakePath({ programmeId: programme.id, intakeYear: year })}?${new URLSearchParams({ tab: next })}`,
          )
        }
        label={content.tabs}
        tabs={[
          {
            value: 'batches',
            label: content.batches,
            icon: <FolderOpenOutlined aria-hidden="true" />,
            content: (
              <Stack spacing={2.75}>
                <Box component="section" aria-label={content.overview}>
                  {applications.error ? (
                    <ErrorNotice error={applications.error} />
                  ) : applications.isLoading || !intakeApplications ? (
                    <Loading />
                  ) : (
                    <ApplicationSummaryCards summary={summary} totalHint={content.totalHint} />
                  )}
                </Box>
                <ZipUploadPanel
                  file={file}
                  busy={busy}
                  error={uploadError}
                  onSelect={(next) => {
                    setFile(next)
                    setUploadError(undefined)
                  }}
                  onImport={() => void importBatch()}
                />
                <BatchList
                  batches={batches.currentData ? pagedBatches : undefined}
                  isLoading={batches.isLoading}
                  error={batches.error}
                  page={pagination.page}
                  pageSize={pagination.pageSize}
                  total={sortedBatches.length}
                  onPageChange={pagination.setPage}
                  onPageSizeChange={pagination.setPageSize}
                />
              </Stack>
            ),
          },
          {
            value: 'criteria',
            label: content.criteria,
            icon: <SlidersOutlined aria-hidden="true" />,
            content: <CriteriaPage programmeId={programme.id} />,
          },
          {
            value: 'analytics',
            label: content.analytics,
            icon: <BarChartOutlined aria-hidden="true" />,
            content:
              applications.error || batches.error ? (
                <ErrorNotice error={applications.error ?? batches.error} />
              ) : intakeApplications && batches.currentData ? (
                <Suspense fallback={<Loading />}>
                  <CourseAnalytics
                    counts={summary}
                    total={summary.total}
                    batches={batches.currentData}
                    scores={intakeApplications.map(assessmentScore)}
                  />
                </Suspense>
              ) : (
                <Loading />
              ),
          },
        ]}
      />
    </Page>
  )
}
