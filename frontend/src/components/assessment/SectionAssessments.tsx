/** Score breakdown tab: a score bar and justification for each assessed section. */
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  LinearProgress,
  Stack,
  Typography,
} from '@mui/material'
import { sectionKeys, type AssessmentRun } from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import MainCard from '../../mantis/components/MainCard'

export function SectionAssessments({ run }: { run: AssessmentRun }) {
  const content = useContent('sectionAssessments')
  return (
    <MainCard title={content.title} subheader={content.description}>
      {sectionKeys.map((key, index) => {
        const section = run.sections.find((item) => item.key === key)
        const score = section?.score ?? null
        return (
          <Accordion key={key} defaultExpanded={index === 0}>
            <AccordionSummary
              id={`section-${key}-heading`}
              aria-controls={`section-${key}-details`}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                sx={{ alignItems: { sm: 'center' }, width: 1, pr: 2, gap: { xs: 0.5, sm: 2 } }}
              >
                <Typography variant="subtitle1" component="span" sx={{ flex: 1 }}>
                  {content.sectionNames[key]}
                </Typography>
                <LinearProgress
                  aria-hidden="true"
                  variant="determinate"
                  value={score ?? 0}
                  sx={{ width: { xs: 1, sm: 180 } }}
                />
                <Typography
                  component="span"
                  sx={{ width: { sm: 120 }, textAlign: { sm: 'right' } }}
                >
                  {content.sectionScore(score)}
                </Typography>
              </Stack>
            </AccordionSummary>
            <AccordionDetails>
              <Stack spacing={1.5}>
                <Typography sx={{ lineHeight: 1.8, whiteSpace: 'pre-line' }}>
                  {section?.explanation ?? content.notAssessed}
                </Typography>
                {section && <Typography color="text.secondary">{section.uncertainty}</Typography>}
              </Stack>
            </AccordionDetails>
          </Accordion>
        )
      })}
    </MainCard>
  )
}
