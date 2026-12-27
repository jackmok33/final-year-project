// Adapted from Mantis 4.0.1 sections/components-overview/tabs/{BasicTabs,IconTabs}.tsx
// and the tab bar of views/apps/profiles/account.tsx.
import { useId, type ReactElement, type ReactNode } from 'react'
import { Box, Stack, Tab, Tabs } from '@mui/material'
import MainCard from './MainCard'

export interface WorkspaceTab {
  value: string
  label: string
  icon?: ReactElement
  content: ReactNode
  disabled?: boolean
}

export default function TabsCard({
  value,
  onChange,
  tabs,
  label,
  action,
  minHeight = 0,
}: {
  value: string
  onChange: (value: string) => void
  tabs: WorkspaceTab[]
  label: string
  action?: ReactNode
  minHeight?: number
}) {
  const id = useId()
  return (
    <Box sx={{ minWidth: 0 }}>
      <MainCard content={false} border={false} boxShadow>
        <Box sx={{ px: { xs: 1, sm: 2 } }}>
          <Stack direction="row" sx={{ alignItems: 'center', gap: 2 }}>
            <Tabs
              value={value}
              onChange={(_, next: string) => onChange(next)}
              aria-label={label}
              variant="scrollable"
              scrollButtons="auto"
              sx={{ flex: 1, minWidth: 0 }}
            >
              {tabs.map((tab) => (
                <Tab
                  key={tab.value}
                  value={tab.value}
                  label={tab.label}
                  icon={tab.icon}
                  iconPosition="start"
                  disabled={tab.disabled}
                  id={`${id}-${tab.value}`}
                  aria-controls={`${id}-${tab.value}-panel`}
                />
              ))}
            </Tabs>
            {action}
          </Stack>
        </Box>
      </MainCard>
      {tabs.map((tab) => (
        <Box
          key={tab.value}
          role="tabpanel"
          hidden={value !== tab.value}
          id={`${id}-${tab.value}-panel`}
          aria-labelledby={`${id}-${tab.value}`}
          sx={{ minHeight, pt: 2.5 }}
        >
          {value === tab.value && tab.content}
        </Box>
      ))}
    </Box>
  )
}
