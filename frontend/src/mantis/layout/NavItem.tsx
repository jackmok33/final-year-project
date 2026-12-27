// Adapted from seed/src/layout/DashboardLayout/Drawer/DrawerContent/Navigation/NavItem.tsx.
// The presentation is Mantis's vertical item in its expanded and mini-drawer
// states; routing and selection are supplied by the workspace rather than the
// template's Next.js/menu store.
import type { ReactNode } from 'react'
import Box from '@mui/material/Box'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { Link } from 'react-router-dom'

interface Props {
  label: string
  to: string
  icon?: ReactNode
  selected: boolean
  onClick: () => void
  ariaLabel?: string
  /** Nesting depth; children of a collapse are level 2. */
  level?: number
  /** False renders the mini drawer's icon-only item. */
  drawerOpen?: boolean
}

export default function NavItem({
  label,
  to,
  icon,
  selected,
  onClick,
  ariaLabel,
  level = 1,
  drawerOpen = true,
}: Props) {
  return (
    <Box sx={{ position: 'relative' }}>
      <Tooltip title={drawerOpen ? '' : label} placement="right">
        <ListItemButton
          component={Link}
          to={to}
          selected={selected}
          onClick={onClick}
          aria-label={ariaLabel ?? (drawerOpen ? undefined : label)}
          aria-current={selected ? 'page' : undefined}
          sx={{
            pl: drawerOpen ? `${level * 28}px` : 1.5,
            pr: drawerOpen ? 2 : 1.5,
            py: drawerOpen ? 1 : 1.25,
            ...(drawerOpen
              ? {
                  '&:hover': { bgcolor: 'primary.lighter' },
                  '&.Mui-selected': {
                    bgcolor: 'primary.lighter',
                    borderRight: '2px solid',
                    borderColor: 'primary.main',
                    color: 'primary.main',
                    '&:hover': { color: 'primary.main', bgcolor: 'primary.lighter' },
                  },
                }
              : {
                  '&:hover': { bgcolor: 'transparent' },
                  '&.Mui-selected': {
                    bgcolor: 'transparent',
                    '&:hover': { bgcolor: 'transparent' },
                  },
                }),
          }}
        >
          {icon && (
            <ListItemIcon
              sx={{
                minWidth: 28,
                color: selected ? 'primary.main' : 'text.primary',
                fontSize: drawerOpen ? '1rem' : '1.25rem',
                ...(!drawerOpen && {
                  borderRadius: 1.5,
                  width: 36,
                  height: 36,
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: selected ? 'primary.lighter' : 'transparent',
                  '&:hover': { bgcolor: selected ? 'primary.lighter' : 'secondary.lighter' },
                }),
              }}
            >
              {icon}
            </ListItemIcon>
          )}
          {drawerOpen && (
            <ListItemText
              primary={
                <Typography
                  variant="h6"
                  component="span"
                  sx={{
                    color: selected ? 'primary.main' : 'text.primary',
                    whiteSpace: 'normal',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {label}
                </Typography>
              }
            />
          )}
        </ListItemButton>
      </Tooltip>
    </Box>
  )
}
