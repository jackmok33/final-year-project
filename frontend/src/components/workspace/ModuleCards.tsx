/** Programme cards on the landing page: decision counts and one link per intake. */
import BookOutlined from '@ant-design/icons/BookOutlined'
import RightOutlined from '@ant-design/icons/RightOutlined'
import {
  Box,
  Divider,
  List,
  ListItemButton,
  ListItemText,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { intakePath } from '../../app/paths'
import type { ApplicationSummary } from '../../domain/applicationSummary'
import { programmeIntakeLabel, programmeName } from '../../domain/programmeDisplay'
import type { Programme } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import Avatar from '../../mantis/components/Avatar'
import MainCard from '../../mantis/components/MainCard'

/** Responsive grid that holds one ModuleCard per programme. */
export function ModuleCards({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0,1fr)',
          sm: 'repeat(2,minmax(0,1fr))',
          lg: 'repeat(3,minmax(0,1fr))',
        },
        gap: { xs: 2, md: 2.75 },
      }}
    >
      {children}
    </Box>
  )
}

export function ModuleCard({
  module,
  years,
  summary,
  summaries = {},
  loading = false,
}: {
  module: Programme
  years: string[]
  /** Counts for the whole programme; left out when they could not be read. */
  summary?: ApplicationSummary
  /** Counts per intake year. */
  summaries?: Record<string, ApplicationSummary>
  loading?: boolean
}) {
  const content = useContent('moduleCards')
  const shortName = programmeName(module)
  return (
    <MainCard content={false} sx={{ minWidth: 0 }}>
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center', p: 2.5 }}>
        <Avatar aria-hidden="true" variant="rounded" sx={{ fontSize: '1.25rem' }}>
          <BookOutlined />
        </Avatar>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h5" component="h2" sx={{ overflowWrap: 'anywhere' }}>
            {shortName}
          </Typography>
          {shortName !== module.name && (
            <Typography variant="body2" color="text.secondary">
              {module.name}
            </Typography>
          )}
        </Box>
      </Stack>
      <Divider />
      {(loading || summary) && (
        <>
          <Stack direction="row" component="dl" sx={{ m: 0, py: 2 }}>
            {(
              [
                [content.applications, summary?.total],
                [content.offers, summary?.offers],
                [content.pending, summary?.pending],
              ] as const
            ).map(([label, value], index) => (
              <Stack
                key={label}
                sx={{
                  flex: 1,
                  alignItems: 'center',
                  flexDirection: 'column-reverse',
                  borderLeft: index ? 1 : 0,
                  borderColor: 'divider',
                }}
              >
                <Typography component="dt" variant="body2" color="text.secondary">
                  {label}
                </Typography>
                <Typography component="dd" variant="h4" sx={{ m: 0 }}>
                  {value ?? <Skeleton width={24} />}
                </Typography>
              </Stack>
            ))}
          </Stack>
          <Divider />
        </>
      )}
      <List component="div" disablePadding>
        {years.map((year, index) => {
          const label = programmeIntakeLabel(module, year)
          const counts = summaries[year]
          return (
            <ListItemButton
              key={year}
              component={Link}
              to={intakePath({ programmeId: module.id, intakeYear: year })}
              aria-label={content.openProgramme(label)}
              divider={index < years.length - 1}
              sx={{ px: 2.5, py: 1.25 }}
            >
              <ListItemText
                primary={
                  <Typography variant="subtitle1" component="h3" sx={{ overflowWrap: 'anywhere' }}>
                    {label}
                  </Typography>
                }
                secondary={counts ? content.intakeSummary(counts.total, counts.pending) : undefined}
              />
              <RightOutlined
                aria-hidden="true"
                style={{ fontSize: '0.75rem', color: 'var(--ucl-palette-primary-main)' }}
              />
            </ListItemButton>
          )
        })}
      </List>
    </MainCard>
  )
}
