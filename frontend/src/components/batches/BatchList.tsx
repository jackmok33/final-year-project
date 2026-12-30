/** Numbered upload batches with date/time, AI progress and outcome counts. */
import FolderOutlined from '@ant-design/icons/FolderOutlined'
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
  Typography,
  type ChipProps,
} from '@mui/material'
import { Link } from 'react-router-dom'
import { batchPath } from '../../app/paths'
import type { BatchSummary } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import EmptyTable from '../../mantis/components/EmptyTable'
import TablePagination from '../../mantis/components/TablePagination'
import { ErrorNotice, Loading } from '../shared/common'
import LinearWithLabel from '../../mantis/components/LinearWithLabel'
import MainCard from '../../mantis/components/MainCard'
import Avatar from '../../mantis/components/Avatar'
import { displayTime } from '../shared/files'

export function BatchList({
  batches,
  isLoading,
  error,
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: {
  batches?: BatchSummary[]
  isLoading: boolean
  error?: unknown
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
}) {
  const content = useContent('batchList')
  return (
    <MainCard title={content.batches} content={false}>
      <ErrorNotice error={error} />
      {isLoading ? (
        <Loading />
      ) : (
        batches && (
          <>
            <TableContainer>
              <Table aria-label={content.batches} sx={{ minWidth: 1000 }}>
                <TableHead>
                  <TableRow>
                    {[
                      content.batch,
                      content.date,
                      content.applicants,
                      content.assessment,
                      content.unconditional,
                      content.conditional,
                      content.reject,
                      content.pendingDecision,
                    ].map((label, i) => (
                      <TableCell key={label} align={i > 1 ? 'center' : 'left'}>
                        {label}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {batches.map((batch) => (
                    <TableRow key={batch.id} hover>
                      <TableCell>
                        <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center' }}>
                          <Avatar aria-hidden="true" variant="rounded" size="sm">
                            <FolderOutlined />
                          </Avatar>
                          <MuiLink
                            component={Link}
                            variant="subtitle1"
                            to={batchPath({
                              programmeId: batch.programmeId,
                              intakeYear: batch.intakeYear,
                              batchId: batch.id,
                            })}
                          >
                            {content.batchName(batch.sequence)}
                          </MuiLink>
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {displayTime(batch.uploadedAt)}
                      </TableCell>
                      <TableCell align="center">{batch.applicantCount}</TableCell>
                      <TableCell>
                        <LinearWithLabel
                          value={(100 * batch.progress.assessed) / (batch.applicantCount || 1)}
                          label={content.assessed(batch.progress.assessed, batch.applicantCount)}
                          labelWidth={65}
                          sx={{ minWidth: 150 }}
                        />
                        {batch.progress.failed > 0 && (
                          <Typography variant="caption" color="error">
                            {content.failed(batch.progress.failed)}
                          </Typography>
                        )}
                      </TableCell>
                      <OutcomeCount count={batch.unconditionalCount ?? 0} color="success" />
                      <OutcomeCount count={batch.conditionalCount ?? 0} color="info" />
                      <OutcomeCount count={batch.rejectCount ?? 0} color="error" />
                      <OutcomeCount count={batch.pendingReviewCount} color="warning" />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            {!batches.length && <EmptyTable msg={content.empty} />}
            <TablePagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={onPageChange}
              onPageSizeChange={onPageSizeChange}
              labels={content.pagination}
            />
          </>
        )
      )}
    </MainCard>
  )
}

/** Coloured chip for outcomes that have applicants; zero stays plain so the eye skips it. */
function OutcomeCount({ count, color }: { count: number; color: ChipProps['color'] }) {
  return (
    <TableCell align="center">
      {count ? (
        <Chip label={count} color={color} variant="combined" sx={{ minWidth: 32 }} />
      ) : (
        <Typography component="span" color="text.secondary">
          {count}
        </Typography>
      )}
    </TableCell>
  )
}
