/** Review summary: overall score, AI result, tutor decision and the Re-run / Decision buttons. */
import { Box, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import {
  aiRecommendation,
  isAssessmentReady,
  decisionOutcome,
  type AssessmentRun,
  type Decision,
} from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import CircularWithLabel from '../../mantis/components/CircularWithLabel'
import { Status } from '../shared/common'

export function RecommendationSummary({
  run,
  decision,
  actions,
}: {
  run: AssessmentRun
  decision?: Decision
  actions?: ReactNode
}) {
  const content = useContent('recommendationSummary')
  const ready = isAssessmentReady(run)
  const recommendation = aiRecommendation(run)
  const score = ready ? run.overall : null
  const row = { justifyContent: 'space-between', alignItems: 'center', gap: 2 }
  return (
    <Box component="section" aria-label={content.reviewTabs}>
      <Stack spacing={2.5}>
        <Stack sx={{ alignItems: 'center', gap: 1 }}>
          <CircularWithLabel
            value={score}
            label={ready ? content.scoreValue(score) : content.notAvailable}
            ariaLabel={content.overall}
          />
          <Typography variant="body2" color="text.secondary">
            {content.overall}
          </Typography>
        </Stack>
        <Stack spacing={1.5}>
          <Stack direction="row" sx={row}>
            <Typography>{content.ai}</Typography>
            {recommendation ? (
              <Status label={recommendation} />
            ) : (
              <Typography>{content.notAvailable}</Typography>
            )}
          </Stack>
          <Stack direction="row" sx={row}>
            <Typography>{content.decision}</Typography>
            <Status
              label={decisionOutcome(decision?.runId === run.id ? decision.outcome : undefined)}
            />
          </Stack>
        </Stack>
        {actions}
      </Stack>
    </Box>
  )
}
