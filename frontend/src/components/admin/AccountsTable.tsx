/** Admin users table: name, email, role, status and Edit action. */
import MainCard from '../../mantis/components/MainCard'
import { useContent } from '../../hooks/useContent'
import EditOutlined from '@ant-design/icons/EditOutlined'
import {
  Box,
  Button,
  Chip,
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
import Avatar from '../../mantis/components/Avatar'
import { Status } from '../shared/common'
import { initials } from '../shared/initials'

export function AccountsTable({ users, onEdit }: { users: User[]; onEdit: (user: User) => void }) {
  const content = useContent('accountsTable')
  return (
    <MainCard title={content.accounts} content={false}>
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
              {[content.user, content.role, content.state, content.actions].map((label, i) => (
                <TableCell key={i}>{label}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id} hover>
                <TableCell>
                  <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center' }}>
                    <Avatar aria-hidden="true">{initials(u.name)}</Avatar>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="subtitle1">{u.name}</Typography>
                      <Typography color="text.secondary">{u.email}</Typography>
                    </Box>
                  </Stack>
                </TableCell>
                <TableCell>
                  <Chip
                    label={content.roleLabel(u.roles)}
                    variant="outlined"
                    color={u.roles.includes('admin') ? 'primary' : 'secondary'}
                  />
                </TableCell>
                <TableCell>
                  <Status label={u.active ? content.active : content.inactive} />
                </TableCell>
                <TableCell>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<EditOutlined aria-hidden="true" />}
                    onClick={() => onEdit(u)}
                    aria-label={content.editLabel(u.name)}
                  >
                    {content.edit}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {!users.length && (
              <TableRow>
                <TableCell colSpan={4}>{content.empty}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </MainCard>
  )
}
