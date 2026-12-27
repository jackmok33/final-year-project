/** Programme cards on the landing page: one linked row per intake with its own counts. */
import BookOutlined from '@ant-design/icons/BookOutlined'
import RightOutlined from '@ant-design/icons/RightOutlined'
import { Box, Divider, List, ListItemButton, Skeleton, Stack, Typography } from '@mui/material'
import { useId, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { intakePath } from '../../app/paths'
import type { ApplicationSummary } from '../../domain/applicationSummary'
import {
  compactIntakeYear,
  programmeIntakeLabel,
  programmeName,
} from '../../domain/programmeDisplay'
import type { Programme } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import Avatar from '../../mantis/components/Avatar'
import MainCard from '../../mantis/components/MainCard'
import { ErrorNotice } from '../shared/common'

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

// The year, three counts and the arrow line up between the heading and every intake row.
const columns = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0,1.1fr) repeat(3,minmax(0,1fr)) 12px',
  columnGap: 1,
  alignItems: 'center',
  px: 2.5,
}

export function ModuleCard({
  module,
  years,
  summaries = {},
  loading = false,
  error,
}: {
  module: Programme
  years: string[]
  /** Counts per intake year; a year without an entry could not be read. */
  summaries?: Record<string, ApplicationSummary>
  loading?: boolean
  /** Why the counts are missing or out of date. */
  error?: unknown
}) {
  const content = useContent('moduleCards')
  const id = useId()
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
      {!!error && (
        <Box sx={{ p: 2.5 }}>
          <ErrorNotice error={error} />
        </Box>
      )}
      <Box
        aria-hidden="true"
        sx={{ ...columns, py: 1, bgcolor: 'grey.50', borderBottom: 1, borderColor: 'divider' }}
      >
        <Typography variant="caption" color="text.secondary">
          {content.intake}
        </Typography>
        {[content.applications, content.offers, content.pending].map((label) => (
          <Typography
            key={label}
            variant="caption"
            color="text.secondary"
            sx={{ textAlign: 'center' }}
          >
            {label}
          </Typography>
        ))}
      </Box>
      <List component="div" disablePadding>
        {years.map((year, index) => {
          const counts = summaries[year]
          return (
            <ListItemButton
              key={year}
              component={Link}
              to={intakePath({ programmeId: module.id, intakeYear: year })}
              aria-label={content.openProgramme(programmeIntakeLabel(module, year))}
              aria-describedby={counts && `${id}-${index}`}
              divider={index < years.length - 1}
              sx={{ ...columns, py: 1.75 }}
            >
              <Typography variant="subtitle1" component="h3" sx={{ overflowWrap: 'anywhere' }}>
                {compactIntakeYear(year)}
              </Typography>
              {(['total', 'offers', 'pending'] as const).map((key) => (
                <Typography
                  key={key}
                  variant="h5"
                  component="span"
                  color={counts?.[key] ? 'text.primary' : 'text.secondary'}
                  sx={{ display: 'flex', justifyContent: 'center' }}
                >
                  {counts?.[key] ?? (loading ? <Skeleton width={20} /> : content.notAvailable)}
                </Typography>
              ))}
              <RightOutlined
                aria-hidden="true"
                style={{ fontSize: '0.75rem', color: 'var(--ucl-palette-primary-main)' }}
              />
              {counts && (
                <span id={`${id}-${index}`} hidden>
                  {content.intakeSummary(counts.total, counts.offers, counts.pending)}
                </span>
              )}
            </ListItemButton>
          )
        })}
      </List>
    </MainCard>
  )
}
