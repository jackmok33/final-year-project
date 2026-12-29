/** Applicant queue for a batch or intake: search, filters, sorting, CSV export and Add applicant. */
import { Alert, Box, Typography } from '@mui/material'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  PROGRAMMES_PATH,
  applicationsPath,
  intakePath,
  intakeYearFromSegment,
  matchesRouteScope,
  newApplicationPath,
} from '../../app/paths'
import { useBatchQuery, useCommandMutation } from '../../app/api'
import { useWorkspace } from '../../hooks/useWorkspace'
import { ApplicationFilters } from '../../components/applications/ApplicationFilters'
import {
  ApplicationTable,
  type ApplicantRow,
  type ApplicantSort,
  type ApplicantSortColumn,
} from '../../components/applications/ApplicationTable'
import { ApplicationSummaryCards } from '../../components/shared/ApplicationSummaryCards'
import { Confirm, ErrorNotice, Loading, Page } from '../../components/shared/common'
import MainCard from '../../mantis/components/MainCard'
import EmptyTable from '../../mantis/components/EmptyTable'
import TablePagination from '../../mantis/components/TablePagination'
import { applicantProfile } from '../../services/presentation/applicantPresentation'
import { programmeIntakeLabel } from '../../domain/programmeDisplay'
import {
  applicantReadiness,
  applicantStatus,
  applicantStatuses,
  aiRecommendation,
  assessmentScore,
  latestRun,
  type ApplicationListItem,
} from '../../domain/types'
import { applicationIntakeYear, intakeYears, normalizeIntakeYear } from '../../domain/intakes'
import { batchApplications } from '../../domain/batches'
import { assessmentProgress, summarizeApplications } from '../../domain/applicationSummary'
import { useContent } from '../../hooks/useContent'
import { useLiveApplications } from '../../hooks/useLiveQuery'
import { usePagination } from '../../hooks/usePagination'

export function ApplicationsPage() {
  const content = useContent('applicationsPage')
  const workspace = useWorkspace()
  const params = useParams()
  const { batchId } = params
  const batchQuery = useBatchQuery(batchId ?? '', { skip: !batchId })
  const batch = batchQuery.currentData
  const programme = batchId
    ? workspace.programmes.find((p) => p.id === batch?.programmeId)
    : params.programmeId
      ? workspace.programmes.find((p) => p.id === params.programmeId)
      : workspace.programme
  const year =
    batch?.intakeYear ??
    intakeYearFromSegment(params.intake) ??
    normalizeIntakeYear(workspace.intakeYear ?? programme?.year ?? '') ??
    workspace.intakeYear ??
    programme?.year ??
    ''
  const scopeMatches = Boolean(
    programme &&
    matchesRouteScope(params, {
      programmeId: programme.id,
      intakeYear: year,
      batchId: batch?.id,
    }),
  )
  const applications = useLiveApplications(programme?.id ?? '', { skip: !scopeMatches })
  const [status, setStatus] = useState('all')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<ApplicantSort>({ column: 'submittedAt', direction: 'desc' })
  const [deleting, setDeleting] = useState<ApplicationListItem>()
  const [command, mutation] = useCommandMutation()
  const scoped = (
    batch
      ? batchApplications(batch, applications.currentData ?? [])
      : (applications.currentData ?? [])
  ).filter((a) => programme && applicationIntakeYear(a, programme) === year)
  function sortValue({ application, profile, index }: ApplicantRow): string | number | null {
    switch (sort.column) {
      case 'id':
        return index + 1
      case 'name':
        return profile.name
      case 'studentId':
        return profile.studentId
      case 'documents':
        return content.readinessLabels[applicantReadiness(application.documentTypes)]
      case 'university':
        return profile.university || null
      case 'score':
        return assessmentScore(application)
      case 'recommendation':
        return aiRecommendation(latestRun(application)) ?? null
      case 'status':
        return applicantStatuses.indexOf(applicantStatus(application))
      case 'submittedAt':
        return Date.parse(application.submittedAt)
    }
  }
  const rows = scoped
    .map((application, index) => ({ application, index, profile: applicantProfile(application) }))
    .filter(
      (row) =>
        (status === 'all' ||
          status === applicantStatus(row.application) ||
          status === applicantReadiness(row.application.documentTypes)) &&
        `${row.profile.name} ${row.profile.studentId} ${row.application.id}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => {
      const left = sortValue(a)
      const right = sortValue(b)
      // Missing values stay last in either direction; zero is still a real score.
      if (left === null) return right === null ? a.index - b.index : 1
      if (right === null) return -1
      const comparison =
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : String(left).localeCompare(String(right), 'en', { numeric: true, sensitivity: 'base' })
      return (sort.direction === 'asc' ? comparison : -comparison) || a.index - b.index
    })
  const pagination = usePagination(rows.length, 5)

  if (workspace.isLoading || applications.isLoading || (batchId && batchQuery.isLoading))
    return <Loading />
  if (workspace.error) return <ErrorNotice error={workspace.error} />
  if (batchId && (batchQuery.error || !batch || batch.id !== batchId || !programme))
    return <ErrorNotice error={batchQuery.error ?? content.batchUnavailable} />
  if (params.programmeId && !scopeMatches) return <ErrorNotice error={content.scopeUnavailable} />
  if (!programme) return <Alert severity="info">{content.noWorkspaceMessage}</Alert>
  if (
    params.intake &&
    !normalizeIntakeYear(year) &&
    !intakeYears(programme, applications.currentData ?? []).includes(year)
  )
    return <ErrorNotice error={content.scopeUnavailable} />
  const summary = summarizeApplications(scoped)
  const progress = assessmentProgress(scoped)
  function filter(change: () => void) {
    pagination.resetPage()
    change()
  }
  function toggleSort(column: ApplicantSortColumn) {
    filter(() =>
      setSort((current) => ({
        column,
        direction: current.column === column && current.direction === 'asc' ? 'desc' : 'asc',
      })),
    )
  }
  async function deleteApplicant() {
    if (!deleting || mutation.isLoading) return
    try {
      await command({ op: 'deleteApplicant', id: deleting.id, confirmed: true }).unwrap()
      setDeleting(undefined)
    } catch {
      /* Show the failed mutation in the dialog. */
    }
  }
  return (
    <Page
      title={batch ? content.batchName(batch.sequence) : content.applicants}
      breadcrumbs={[
        { title: content.programmes, to: PROGRAMMES_PATH },
        {
          title: programmeIntakeLabel(programme, year),
          to: intakePath({ programmeId: programme.id, intakeYear: year }),
        },
        {
          title: batch ? content.batchName(batch.sequence) : content.applicants,
          to: applicationsPath({ programmeId: programme.id, intakeYear: year, batchId: batch?.id }),
        },
      ]}
    >
      <ErrorNotice error={applications.error} />
      {applications.currentData && (
        <ApplicationSummaryCards summary={summary} totalHint={content.batchHint} />
      )}
      {progress.queued + progress.processing > 0 && (
        <Alert severity="info" role="status">
          {content.assessing(progress, scoped.length)}
        </Alert>
      )}
      <MainCard content={false}>
        <Box sx={{ p: 2.5 }}>
          <ApplicationFilters
            search={search}
            status={status}
            sort={sort}
            setSearch={(value) => filter(() => setSearch(value))}
            setStatus={(value) => filter(() => setStatus(value))}
            setSort={(value) => filter(() => setSort(value))}
            addPath={newApplicationPath({
              programmeId: programme.id,
              intakeYear: year,
              batchId: batch?.id,
            })}
          />
        </Box>
        <ApplicationTable
          scope={{ programmeId: programme.id, intakeYear: year }}
          rows={rows.slice(pagination.startIndex, pagination.endIndex)}
          sort={sort}
          onSort={toggleSort}
          onDelete={setDeleting}
        />
        {!rows.length && <EmptyTable msg={content.noMatches} />}
        <TablePagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={rows.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
          labels={content.pagination}
        />
      </MainCard>
      <Confirm
        open={!!deleting}
        title={content.deleteTitle}
        onClose={() => setDeleting(undefined)}
        onConfirm={() => void deleteApplicant()}
        busy={mutation.isLoading}
      >
        <Typography variant="subtitle1">
          {deleting ? applicantProfile(deleting).name : ''}
        </Typography>
        <Typography>{content.deleteDescription}</Typography>
        <ErrorNotice error={mutation.error} />
      </Confirm>
    </Page>
  )
}
