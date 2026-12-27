/** Sidebar navigation: dashboard, programme/intake or admin links, and the signed-in user. */
import BookOutlined from '@ant-design/icons/BookOutlined'
import { Box, Link as MuiLink, List, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PROGRAMMES_PATH } from '../../app/paths'
import { headerHeight } from '../../app/theme'
import type { User } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import SimpleBarScroll from '../../mantis/components/SimpleBarScroll'
import DrawerHeaderStyled from '../../mantis/layout/DrawerHeaderStyled'
import NavCollapse from '../../mantis/layout/NavCollapse'
import NavItem from '../../mantis/layout/NavItem'
import NavUser from '../../mantis/layout/NavUser'
import { initials } from '../shared/initials'
import { UclLogo } from './UclLogo'

export interface NavigationItem {
  id: string
  label: string
  path: string
  selected: boolean
  icon?: ReactNode
}

export interface NavigationProgramme {
  id: string
  /** Compact name such as CSML, with the full course name as its caption. */
  label: string
  caption?: string
  intakes: { id: string; label: string; year: string; path: string; selected: boolean }[]
}

export function WorkspaceNavigation({
  admin,
  items,
  programmes = [],
  user,
  drawerOpen = true,
  onNavigate,
}: {
  admin: boolean
  items: NavigationItem[]
  programmes?: NavigationProgramme[]
  user?: User
  drawerOpen?: boolean
  onNavigate: () => void
}) {
  const content = useContent('workspaceNavigation')
  const caption = (label: string) =>
    drawerOpen && (
      <Typography variant="subtitle2" component="p" color="text.secondary" sx={{ pl: 3, mb: 1 }}>
        {label}
      </Typography>
    )
  return (
    <Stack
      component="nav"
      aria-label={content.workspaceNavigation}
      sx={{ height: '100%', minHeight: 0, whiteSpace: 'normal' }}
    >
      <DrawerHeaderStyled open={drawerOpen} sx={{ minHeight: headerHeight, flexShrink: 0 }}>
        <MuiLink
          component={Link}
          to={admin ? '/admin/users' : PROGRAMMES_PATH}
          onClick={onNavigate}
          sx={{ display: 'inline-flex' }}
        >
          <Box
            sx={{
              '& img': { width: drawerOpen ? 115 : 44, p: 0 },
            }}
          >
            <UclLogo />
          </Box>
        </MuiLink>
      </DrawerHeaderStyled>
      <SimpleBarScroll>
        <Box sx={{ pt: 2 }}>
          <Box sx={{ mb: 1.5 }}>
            {caption(admin ? content.administration : content.workspace)}
            <List component="div" disablePadding>
              {items.map(({ id, label, path, icon, selected }) => (
                <NavItem
                  key={id}
                  label={label}
                  to={path}
                  icon={icon}
                  selected={selected}
                  drawerOpen={drawerOpen}
                  onClick={onNavigate}
                />
              ))}
            </List>
          </Box>
          {programmes.length > 0 && (
            <Box sx={{ mb: 1.5 }}>
              {caption(content.programme)}
              <List component="div" disablePadding>
                {programmes.map((programme) => (
                  <NavCollapse
                    key={programme.id}
                    label={programme.label}
                    caption={programme.caption}
                    icon={<BookOutlined aria-hidden="true" />}
                    drawerOpen={drawerOpen}
                    onNavigate={onNavigate}
                    items={programme.intakes.map((intake) => ({
                      id: intake.id,
                      label: intake.year,
                      to: intake.path,
                      selected: intake.selected,
                      ariaLabel: content.openModule(intake.label),
                    }))}
                  />
                ))}
              </List>
            </Box>
          )}
        </Box>
      </SimpleBarScroll>
      {user && (
        <NavUser
          name={user.name}
          role={admin ? content.websiteAdministrator : content.admissionsTutor}
          initials={initials(user.name)}
          drawerOpen={drawerOpen}
        />
      )}
    </Stack>
  )
}
