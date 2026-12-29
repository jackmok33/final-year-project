/** Sortable, paginated applicant table for a batch or intake queue. */
import EyeOutlined from '@ant-design/icons/EyeOutlined'
import DeleteOutlined from '@ant-design/icons/DeleteOutlined'
import {
  Chip,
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
  type ChipProps,
} from '@mui/material'
import { Link, useNavigate } from 'react-router-dom'
import { applicationPath, type IntakeScope } from '../../app/paths'
import type { ApplicantStatus, ApplicationListItem } from '../../domain/types'
import {
  applicantReadiness,
  applicantStatus,
  aiRecommendation,
  isAssessmentReady,
  latestRun,
} from '../../domain/types'
import type { applicantProfile } from '../../services/presentation/applicantPresentation'
import { useContent } from '../../hooks/useContent'
import Avatar from '../../mantis/components/Avatar'
import HeaderSort from '../../mantis/components/HeaderSort'
import IconButton from '../../mantis/components/IconButton'
import LinearWithLabel from '../../mantis/components/LinearWithLabel'
import { initials } from '../shared/initials'
import { Status } from '../shared/common'

// Mantis shows its own caret pair instead of the default sort arrow.
function NoIcon() {
  return null
}

const statusColors: Record<ApplicantStatus, ChipProps['color']> = {
  'not started': 'default',
  queued: 'default',
  processing: 'info',
  failed: 'error',
  'needs review': 'warning',
  'unconditional offer': 'success',
  'conditional offer': 'success',
  rejected: 'error',
}

export interface ApplicantRow {
  application: ApplicationListItem
  profile: ReturnType<typeof applicantProfile>
  index: number
}

export type ApplicantSortColumn =
  'id' | 'name' | 'studentId' | 'documents' | 'university' | 'score' | 'recommendation' | 'status'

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
  onDelete: (application: ApplicationListItem) => void
}) {
  const navigate = useNavigate()
  const content = useContent('applicationTable')
  const columns: { column: ApplicantSortColumn; label: string }[] = [
    { column: 'id', label: content.id },
    { column: 'name', label: content.name },
    { column: 'studentId', label: content.studentId },
    { column: 'documents', label: content.documents },
    { column: 'university', label: content.university },
    { column: 'score', label: content.score },
    { column: 'recommendation', label: content.ai },
    { column: 'status', label: content.status },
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
            const status = applicantStatus(app)
            const recommendation = aiRecommendation(run)
            const readiness = applicantReadiness(app.documentTypes)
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
                  <Status label={content.readinessLabels[readiness]} />
                </TableCell>
                <TableCell>{profile.university || content.notAvailable}</TableCell>
                <TableCell>
                  {ready && run.overall !== null ? (
                    <LinearWithLabel
                      value={run.overall}
                      label={run.overall}
                      sx={{ minWidth: 110 }}
                    />
                  ) : (
                    content.notAvailable
                  )}
                </TableCell>
                <TableCell>
                  {recommendation ? <Status label={recommendation} /> : content.notAvailable}
                </TableCell>
                <TableCell>
                  <Chip
                    label={content.statusLabels[status]}
                    color={statusColors[status]}
                    variant="combined"
                  />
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
