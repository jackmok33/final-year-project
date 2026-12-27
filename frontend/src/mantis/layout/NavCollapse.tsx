// Adapted from full-version/src/layout/DashboardLayout/Drawer/DrawerContent/Navigation/NavCollapse.tsx.
// The expanded drawer lists children inline. The mini drawer opens the same
// children in a menu, which stays usable by keyboard. Menu-store hooks are omitted.
import { useId, useState, type ReactNode } from 'react'
import Collapse from '@mui/material/Collapse'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import DownOutlined from '@ant-design/icons/DownOutlined'
import UpOutlined from '@ant-design/icons/UpOutlined'
import { Link } from 'react-router-dom'
import NavItem from './NavItem'

export interface NavChild {
  id: string
  label: string
  to: string
  selected: boolean
  ariaLabel?: string
}

interface Props {
  label: string
  caption?: string
  icon: ReactNode
  items: NavChild[]
  drawerOpen?: boolean
  onNavigate: () => void
}

export default function NavCollapse({
  label,
  caption,
  icon,
  items,
  drawerOpen = true,
  onNavigate,
}: Props) {
  const id = useId()
  const [toggled, setToggled] = useState<boolean>()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const selected = items.some((item) => item.selected)
  // The current group is open until the user opens or closes it.
  const open = toggled ?? selected
  const menuOpen = !drawerOpen && Boolean(anchor)
  const arrowStyle = { fontSize: '0.625rem' }

  return (
    <>
      <Tooltip title={drawerOpen ? '' : label} placement="right">
        <ListItemButton
          id={`${id}-button`}
          aria-label={drawerOpen ? undefined : label}
          aria-expanded={drawerOpen ? open : menuOpen}
          aria-haspopup={drawerOpen ? undefined : 'menu'}
          aria-controls={
            drawerOpen ? (open ? `${id}-items` : undefined) : menuOpen ? `${id}-menu` : undefined
          }
          onClick={(event) => {
            if (drawerOpen) setToggled(!open)
            else setAnchor(event.currentTarget)
          }}
          sx={{
            pl: drawerOpen ? '28px' : 1.5,
            pr: drawerOpen ? 2 : 1.5,
            py: drawerOpen ? 1 : 1.25,
            '&:hover': { bgcolor: drawerOpen ? 'primary.lighter' : 'transparent' },
          }}
        >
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
          {drawerOpen && (
            <>
              <ListItemText
                sx={{ pr: 1 }}
                primary={
                  <Typography
                    variant="h6"
                    component="span"
                    sx={{
                      display: 'block',
                      color: selected ? 'primary.main' : 'text.primary',
                      whiteSpace: 'normal',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {label}
                  </Typography>
                }
                secondary={
                  caption && (
                    <Typography
                      variant="caption"
                      component="span"
                      sx={{ display: 'block', color: 'text.secondary', whiteSpace: 'normal' }}
                    >
                      {caption}
                    </Typography>
                  )
                }
              />
              {open ? (
                <UpOutlined aria-hidden="true" style={arrowStyle} />
              ) : (
                <DownOutlined aria-hidden="true" style={arrowStyle} />
              )}
            </>
          )}
        </ListItemButton>
      </Tooltip>
      {drawerOpen ? (
        <Collapse in={open} timeout="auto" unmountOnExit>
          <List component="div" id={`${id}-items`} sx={{ p: 0 }}>
            {items.map((item) => (
              <NavItem
                key={item.id}
                level={2}
                label={item.label}
                to={item.to}
                selected={item.selected}
                ariaLabel={item.ariaLabel}
                onClick={onNavigate}
              />
            ))}
          </List>
        </Collapse>
      ) : (
        <Menu
          id={`${id}-menu`}
          anchorEl={anchor}
          open={menuOpen}
          onClose={() => setAnchor(null)}
          anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{ list: { 'aria-labelledby': `${id}-button` } }}
        >
          {items.map((item) => (
            <MenuItem
              key={item.id}
              component={Link}
              to={item.to}
              selected={item.selected}
              aria-label={item.ariaLabel}
              aria-current={item.selected ? 'page' : undefined}
              onClick={() => {
                setAnchor(null)
                onNavigate()
              }}
            >
              {item.label}
            </MenuItem>
          ))}
        </Menu>
      )}
    </>
  )
}
