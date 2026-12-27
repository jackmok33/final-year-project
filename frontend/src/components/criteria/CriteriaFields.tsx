/** Numeric weight and threshold inputs for admission criteria. */
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Divider,
  InputLabel,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { useId } from 'react'
import type { Rubric, SectionKey } from '../../domain/types'
import { Card, Status } from '../shared/common'
import { useContent } from '../../hooks/useContent'

export function CriteriaFields({
  rubric,
  total,
  invalidWeights,
  disabled,
  changeWeight,
  changeThreshold,
}: {
  rubric: Rubric
  total: number
  invalidWeights: boolean
  disabled: boolean
  changeWeight: (key: SectionKey, value: string) => void
  changeThreshold: (key: 'rejectBelow' | 'offerFrom' | 'margin', value: string) => void
}) {
  const content = useContent('criteriaFields')
  const id = useId()
  return (
    <Card title={content.sectionWeights}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
          gap: 2.5,
        }}
      >
        {(Object.keys(content.sectionNames) as SectionKey[]).map((key) => (
          <Stack key={key} sx={{ gap: 1, minWidth: 0 }}>
            <InputLabel htmlFor={`${id}-${key}`}>
              {content.weightLabel(content.sectionNames[key])}
            </InputLabel>
            <TextField
              id={`${id}-${key}`}
              type="number"
              value={Number.isNaN(rubric.weights[key]) ? '' : (rubric.weights[key] ?? 0)}
              disabled={disabled}
              onChange={(event) => changeWeight(key, event.target.value)}
              slotProps={{ htmlInput: { min: 0, max: 100, step: 'any' } }}
            />
          </Stack>
        ))}
      </Box>
      <Stack spacing={1}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="subtitle1" component="p">
            {content.total}
          </Typography>
          <Status label={content.totalLabel(total, invalidWeights)} />
        </Stack>
        <LinearProgress
          aria-hidden="true"
          variant="determinate"
          color={invalidWeights ? 'error' : 'primary'}
          value={Number.isFinite(total) ? Math.max(0, Math.min(100, total)) : 0}
        />
      </Stack>
      <Accordion disableGutters>
        <AccordionSummary>{content.recommendationThresholds}</AccordionSummary>
        <AccordionDetails>
          <Stack spacing={2}>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: 'repeat(3,1fr)' },
                gap: 2,
              }}
            >
              {(
                [
                  ['rejectBelow', content.rejectBelow],
                  ['offerFrom', content.offerFrom],
                  ['margin', content.reviewMarginPoints],
                ] as const
              ).map(([key, label]) => (
                <Stack key={key} sx={{ gap: 1, minWidth: 0 }}>
                  <InputLabel htmlFor={`${id}-${key}`}>{label}</InputLabel>
                  <TextField
                    id={`${id}-${key}`}
                    type="number"
                    value={Number.isNaN(rubric[key]) ? '' : rubric[key]}
                    disabled={disabled}
                    onChange={(event) => changeThreshold(key, event.target.value)}
                    slotProps={{ htmlInput: { min: 0, max: 100, step: 'any' } }}
                  />
                </Stack>
              ))}
            </Box>
            <Divider />
            <Typography variant="body2">{content.marginHint}</Typography>
          </Stack>
        </AccordionDetails>
      </Accordion>
    </Card>
  )
}
