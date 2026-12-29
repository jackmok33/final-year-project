/** List of the facts a tutor corrected, beside what the AI had read. */
import { Divider, Stack, Typography } from '@mui/material'
import type { Correction } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import MainCard from '../../mantis/components/MainCard'

export function TutorCorrections({ corrections }: { corrections: Correction[] }) {
  const content = useContent('tutorCorrections')
  if (!corrections.length) return null
  return (
    <MainCard title={content.title}>
      <Stack
        component="ul"
        divider={<Divider component="li" aria-hidden />}
        spacing={2}
        sx={{ m: 0, p: 0, listStyle: 'none' }}
      >
        {corrections.map((correction) => (
          <Stack component="li" key={correction.id} spacing={0.5} sx={{ overflowWrap: 'anywhere' }}>
            <Typography variant="subtitle1" component="h3">
              {content.sectionNames[correction.section]}
            </Typography>
            <Typography>{content.corrected(correction.value)}</Typography>
            <Typography color="text.secondary">{content.original(correction.original)}</Typography>
            <Typography color="text.secondary">{content.reason(correction.reason)}</Typography>
          </Stack>
        ))}
      </Stack>
    </MainCard>
  )
}
