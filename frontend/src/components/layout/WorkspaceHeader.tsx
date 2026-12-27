/** Top header bar: sidebar toggle, product name and the account profile menu. */
import LogoutOutlined from '@ant-design/icons/LogoutOutlined'
import LockOutlined from '@ant-design/icons/LockOutlined'
import SwapOutlined from '@ant-design/icons/SwapOutlined'
import MenuFoldOutlined from '@ant-design/icons/MenuFoldOutlined'
import MenuUnfoldOutlined from '@ant-design/icons/MenuUnfoldOutlined'
import { Divider, ListItemIcon, Menu, MenuItem, Stack, Toolbar, Typography } from '@mui/material'
import { useId } from 'react'
import { Link } from 'react-router-dom'
import { PROGRAMMES_PATH } from '../../app/paths'
import { headerHeight, miniSidebarWidth, sidebarWidth } from '../../app/theme'
import type { User } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import Avatar from '../../mantis/components/Avatar'
import IconButton from '../../mantis/components/IconButton'
import AppBarStyled from '../../mantis/layout/AppBarStyled'
import { initials } from '../shared/initials'

export function WorkspaceHeader({
  user,
  admin,
  accountAnchor,
  onOpenAccount,
  onCloseAccount,
  onOpenNavigation,
  sidebarOpen = true,
  onToggleSidebar,
  onChangePassword,
  onSignOut,
}: {
  user?: User
  admin: boolean
  accountAnchor: HTMLElement | null
  onOpenAccount: (anchor: HTMLElement) => void
  onCloseAccount: () => void
  onOpenNavigation: () => void
  sidebarOpen?: boolean
  onToggleSidebar: () => void
  onChangePassword: () => void
  onSignOut: () => void
}) {
  const content = useContent('workspaceHeader')
  const menuId = useId()
  const width = sidebarOpen ? sidebarWidth : miniSidebarWidth
  return (
    <AppBarStyled
      open={sidebarOpen}
      position="fixed"
      color="inherit"
      elevation={0}
      sx={{
        bgcolor: 'background.paper',
        color: 'text.primary',
        height: headerHeight,
        width: { xs: '100%', md: `calc(100% - ${width}px)` },
        ml: { xs: 0, md: `${width}px` },
        borderBottom: 1,
        borderColor: 'divider',
      }}
    >
      <Toolbar sx={{ minHeight: `${headerHeight}px !important`, gap: 2 }}>
        <IconButton
          color="secondary"
          variant="light"
          sx={{ display: { md: 'none' } }}
          aria-label={content.openNavigation}
          onClick={onOpenNavigation}
        >
          <MenuUnfoldOutlined aria-hidden="true" />
        </IconButton>
        <IconButton
          edge="start"
          color="secondary"
          variant="light"
          sx={{
            display: { xs: 'none', md: 'inline-flex' },
            color: 'text.primary',
            bgcolor: sidebarOpen ? 'transparent' : 'grey.100',
            ml: -1,
          }}
          aria-label={sidebarOpen ? content.collapseNavigation : content.expandNavigation}
          onClick={onToggleSidebar}
        >
          {sidebarOpen ? (
            <MenuFoldOutlined aria-hidden="true" />
          ) : (
            <MenuUnfoldOutlined aria-hidden="true" />
          )}
        </IconButton>
        <Typography variant="h5" component="p" noWrap sx={{ flex: 1, minWidth: 0 }}>
          {content.workspaceName}
        </Typography>
        <IconButton
          aria-label={content.accountMenu}
          aria-haspopup="menu"
          aria-expanded={Boolean(accountAnchor)}
          aria-controls={accountAnchor ? menuId : undefined}
          onClick={(event) => onOpenAccount(event.currentTarget)}
          size="small"
        >
          <Avatar size="sm" aria-hidden="true">
            {initials(user?.name ?? '')}
          </Avatar>
        </IconButton>
        <Menu
          id={menuId}
          anchorEl={accountAnchor}
          open={Boolean(accountAnchor)}
          onClose={onCloseAccount}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{
            paper: {
              sx: (theme) => ({ width: 290, mt: 1, boxShadow: theme.customShadows.z1 }),
            },
            list: { sx: { p: 0, '& .MuiMenuItem-root': { py: 1.25, px: 2.5 } } },
          }}
        >
          <Stack direction="row" sx={{ gap: 1.25, alignItems: 'center', px: 2.5, py: 2.5 }}>
            <Avatar aria-hidden="true">{initials(user?.name ?? '')}</Avatar>
            <Stack sx={{ minWidth: 0 }}>
              <Typography variant="h6" component="p" noWrap>
                {user?.name}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {admin ? content.websiteAdministrator : content.admissionsTutor}
              </Typography>
            </Stack>
          </Stack>
          <Divider sx={{ my: '0 !important' }} />
          <MenuItem onClick={onChangePassword}>
            <ListItemIcon>
              <LockOutlined aria-hidden="true" />
            </ListItemIcon>
            {content.changePassword}
          </MenuItem>
          {user?.roles.length === 2 && (
            <MenuItem
              component={Link}
              to={admin ? PROGRAMMES_PATH : '/admin/users'}
              onClick={onCloseAccount}
            >
              <ListItemIcon>
                <SwapOutlined aria-hidden="true" />
              </ListItemIcon>
              {content.switchToWorkspace(admin ? content.tutorWorkspace : content.adminWorkspace)}
            </MenuItem>
          )}
          <MenuItem onClick={onSignOut}>
            <ListItemIcon>
              <LogoutOutlined aria-hidden="true" />
            </ListItemIcon>
            {content.signOut}
          </MenuItem>
        </Menu>
      </Toolbar>
    </AppBarStyled>
  )
}
