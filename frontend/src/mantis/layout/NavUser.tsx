// Adapted from full-version/src/layout/DashboardLayout/Drawer/DrawerContent/NavUser.tsx.
// Account actions stay in the header profile menu, so the demo dropdown is omitted.
import Box from '@mui/material/Box'
import List from '@mui/material/List'
import ListItem from '@mui/material/ListItem'
import ListItemAvatar from '@mui/material/ListItemAvatar'
import ListItemText from '@mui/material/ListItemText'
import Avatar from '../components/Avatar'

interface Props {
  name: string
  role: string
  initials: string
  drawerOpen?: boolean
}

export default function NavUser({ name, role, initials, drawerOpen = true }: Props) {
  return (
    <Box
      sx={{ p: 1.25, px: drawerOpen ? 3 : 1.25, borderTop: '2px solid', borderTopColor: 'divider' }}
    >
      <List disablePadding>
        <ListItem disablePadding>
          <ListItemAvatar sx={{ minWidth: drawerOpen ? 56 : 40 }}>
            <Avatar aria-hidden="true" sx={{ ...(drawerOpen && { width: 46, height: 46 }) }}>
              {initials}
            </Avatar>
          </ListItemAvatar>
          {drawerOpen && <ListItemText primary={name} secondary={role} sx={{ minWidth: 0 }} />}
        </ListItem>
      </List>
    </Box>
  )
}
