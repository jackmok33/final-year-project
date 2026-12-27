/** Donut chart of tutor decisions with a labelled count and share for each outcome. */
import { Box, List, ListItem, ListItemText, Stack, Typography } from '@mui/material'
import { PieChart } from '@mui/x-charts/PieChart'
import { outcomeColors } from '../../app/theme'
import { useContent } from '../../hooks/useContent'
import Dot from '../../mantis/components/Dot'
import MainCard from '../../mantis/components/MainCard'
import type { AnalyticsCounts } from './CourseAnalytics'

export function OutcomeDonut({ counts, total }: { counts: AnalyticsCounts; total: number }) {
  const content = useContent('courseAnalytics')
  const groups = (['unconditional', 'conditional', 'reject', 'pending'] as const).map((key) => ({
    id: key,
    label: content.outcomes[key],
    value: counts[key],
    color: outcomeColors[key],
  }))
  return (
    <MainCard
      title={content.analyticsTitle}
      subheader={content.analyticsDescription}
      sx={{ height: 1 }}
    >
      <Box sx={{ position: 'relative' }}>
        <PieChart
          aria-label={content.donutLabel}
          hideLegend
          height={230}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          series={[
            {
              data: groups,
              innerRadius: 74,
              outerRadius: 104,
              paddingAngle: 1.5,
              cornerRadius: 3,
              valueFormatter: (item) => content.applicantCount(item.value),
            },
          ]}
        />
        <Stack
          sx={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <Typography variant="h2" component="p">
            {total}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {content.applicants}
          </Typography>
        </Stack>
      </Box>
      <List disablePadding sx={{ mt: 2 }}>
        {groups.map((group) => (
          <ListItem key={group.id} disableGutters disablePadding sx={{ gap: 1.25, py: 0.75 }}>
            <Dot fill={group.color} size={12} />
            <ListItemText primary={group.label} />
            <Typography variant="subtitle1" component="span">
              {group.value}
            </Typography>
            <Typography color="text.secondary" sx={{ width: 48, textAlign: 'right' }}>
              {content.share(group.value / total)}
            </Typography>
          </ListItem>
        ))}
      </List>
    </MainCard>
  )
}
