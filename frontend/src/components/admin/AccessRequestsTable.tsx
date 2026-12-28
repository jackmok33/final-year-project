/** People waiting for an administrator to approve or reject their account request. */
import {
  Button,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import type { User } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import MainCard from '../../mantis/components/MainCard'

export function AccessRequestsTable({
  users,
  busy,
  onApprove,
  onReject,
}: {
  users: User[]
  busy: boolean
  onApprove: (user: User) => void
  onReject: (user: User) => void
}) {
  const content = useContent('accessRequestsTable')
  return (
    <MainCard title={content.title(users.length)} content={false}>
      <TableContainer>
        <Table
          aria-label={content.tableLabel}
          sx={{
            minWidth: 560,
            '& th:first-of-type, & td:first-of-type': { pl: 3 },
            '& th:last-of-type, & td:last-of-type': { pr: 3 },
          }}
        >
          <TableHead>
            <TableRow>
              {[content.person, content.requested, content.actions].map((label) => (
                <TableCell key={label}>{label}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {users.map((user) => (
              <TableRow key={user.id} hover>
                <TableCell>
                  <Typography variant="subtitle1">{user.name}</Typography>
                  <Typography color="text.secondary">{user.email}</Typography>
                </TableCell>
                <TableCell>{user.createdAt ? content.date(user.createdAt) : ''}</TableCell>
                <TableCell>
                  <Stack direction="row" sx={{ gap: 1 }}>
                    <Button
                      size="small"
                      variant="contained"
                      disabled={busy}
                      onClick={() => onApprove(user)}
                      aria-label={content.approveLabel(user.name)}
                    >
                      {content.approve}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      color="error"
                      disabled={busy}
                      onClick={() => onReject(user)}
                      aria-label={content.rejectLabel(user.name)}
                    >
                      {content.reject}
                    </Button>
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Typography color="text.secondary" sx={{ px: 3, py: 2 }}>
        {content.checkIdentity}
      </Typography>
    </MainCard>
  )
}
