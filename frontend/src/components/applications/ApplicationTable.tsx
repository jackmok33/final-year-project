/** Sortable, paginated applicant table for a batch or intake queue. */
import EyeOutlined from '@ant-design/icons/EyeOutlined'
import DeleteOutlined from '@ant-design/icons/DeleteOutlined'
import {
  LinearProgress,
  Link as MuiLink,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Tooltip,
} from '@mui/material'
import { Link, useNavigate } from 'react-router-dom'
import { applicationPath, type IntakeScope } from '../../app/paths'
import type { Application } from '../../domain/types'
import type { ApplicationListItem } from '../../services/contracts'
import {
  applicantReadiness,
  aiRecommendation,
  currentDecision,
  decisionOutcome,
  isAssessmentReady,
  latestRun,
} from '../../domain/types'
import type { applicantProfile } from '../../services/presentation/applicantPresentation'
import { useContent } from '../../hooks/useContent'
import Avatar from '../../mantis/components/Avatar'
import HeaderSort from '../../mantis/components/HeaderSort'
import IconButton from '../../mantis/components/IconButton'
import { initials } from '../shared/initials'
import { Status } from '../shared/common'

// Mantis shows its own caret pair instead of the default sort arrow.
function NoIcon() {
  return null
}

export interface ApplicantRow {
  application: ApplicationListItem
  profile: ReturnType<typeof applicantProfile>
  index: number
}

export type ApplicantSortColumn =
  'id' | 'name' | 'studentId' | 'state' | 'university' | 'score' | 'recommendation' | 'decision'

export interface ApplicantSort {
  column: ApplicantSortColumn | 'submittedAt'
  direction: 'asc' | 'desc'
}

export function ApplicationTable({
  rows,
  scope,
  sort,
  onSort,
  onDelete,
}: {
  rows: ApplicantRow[]
  scope: IntakeScope
  sort: ApplicantSort
  onSort: (column: ApplicantSortColumn) => void
  onDelete: (application: Application) => void
}) {
  const navigate = useNavigate()
  const content = useContent('applicationTable')
  const columns: { column: ApplicantSortColumn; label: string }[] = [
    { column: 'id', label: content.id },
    { column: 'name', label: content.name },
    { column: 'studentId', label: content.studentId },
    { column: 'state', label: content.state },
    { column: 'university', label: content.university },
    { column: 'score', label: content.score },
    { column: 'recommendation', label: content.ai },
    { column: 'decision', label: content.decision },
  ]
  return (
    <TableContainer>
      <Table
        aria-label={content.applicants}
        sx={{
          minWidth: 1060,
          '& .MuiTableCell-head': { whiteSpace: 'nowrap' },
        }}
      >
        <TableHead>
          <TableRow>
            {columns.map(({ column, label }) => (
              <TableCell
                key={column}
                sortDirection={sort.column === column ? sort.direction : false}
              >
                <TableSortLabel
                  active={sort.column === column}
                  direction={sort.column === column ? sort.direction : 'asc'}
                  hideSortIcon
                  slots={{ icon: NoIcon }}
                  onClick={() => onSort(column)}
                >
                  {label}
                  <HeaderSort direction={sort.column === column ? sort.direction : undefined} />
                </TableSortLabel>
              </TableCell>
            ))}
            <TableCell align="center">{content.actions}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ application: app, profile, index }) => {
            const run = latestRun(app)
            const ready = run && isAssessmentReady(run)
            const decision = currentDecision(app)
            const recommendation = aiRecommendation(run)
            const state = applicantReadiness(app.documentTypes)
            const path = applicationPath({ ...scope, batchId: app.batchId, applicationId: app.id })
            return (
              <TableRow key={app.id} hover>
                <TableCell>{index + 1}</TableCell>
                <TableCell>
                  <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center' }}>
                    <Avatar aria-hidden="true" size="sm">
                      {initials(profile.name)}
                    </Avatar>
                    <MuiLink
                      component={Link}
                      variant="subtitle1"
                      to={path}
                      aria-label={content.openApplicant(profile.name)}
                    >
                      {profile.name}
                    </MuiLink>
                  </Stack>
                </TableCell>
                <TableCell>{profile.studentId}</TableCell>
                <TableCell>
                  <Status label={content.readinessLabels[state]} />
                </TableCell>
                <TableCell>{profile.university || content.notAvailable}</TableCell>
                <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {ready && run.overall !== null ? (
                    <Stack direction="row" sx={{ gap: 1.25, alignItems: 'center', minWidth: 110 }}>
                      {run.overall}
                      <LinearProgress
                        aria-hidden="true"
                        variant="determinate"
                        value={run.overall}
                        sx={{ flex: 1 }}
                      />
                    </Stack>
                  ) : (
                    content.notAvailable
                  )}
                </TableCell>
                <TableCell>
                  {recommendation ? <Status label={recommendation} /> : content.notAvailable}
                </TableCell>
                <TableCell>
                  <Status label={decisionOutcome(decision?.outcome)} />
                </TableCell>
                <TableCell>
                  <Stack direction="row" sx={{ justifyContent: 'center', gap: 1 }}>
                    <Tooltip title={content.openApplicant(profile.name)}>
                      <IconButton
                        aria-label={content.openApplicant(profile.name)}
                        onClick={() => navigate(path)}
                        color="secondary"
                      >
                        <EyeOutlined aria-hidden="true" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={content.deleteApplicant(profile.name)}>
                      <IconButton
                        aria-label={content.deleteApplicant(profile.name)}
                        onClick={() => onDelete(app)}
                        color="error"
                      >
                        <DeleteOutlined aria-hidden="true" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </TableContainer>
  )
}
