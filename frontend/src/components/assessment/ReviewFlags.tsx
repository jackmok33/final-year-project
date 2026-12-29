/** Review flag list with severity, and the actions for correcting a fact. */
import CheckCircleFilled from '@ant-design/icons/CheckCircleFilled'
import InfoCircleFilled from '@ant-design/icons/InfoCircleFilled'
import WarningFilled from '@ant-design/icons/WarningFilled'
import { Alert, AlertTitle, Button, Stack, Typography } from '@mui/material'
import { flagSection } from '../../domain/corrections'
import type { AssessmentRun, SectionKey } from '../../domain/types'
import { useContent } from '../../hooks/useContent'

export function ReviewFlags({
  run,
  onCorrect,
  canCorrect,
}: {
  run: AssessmentRun
  onCorrect: (section?: SectionKey) => void
  canCorrect: boolean
}) {
  const content = useContent('reviewFlags')
  const flags = run.flags.filter((flag) => flag.code !== 'BACKEND_UNAVAILABLE')
  return (
    <Stack spacing={2}>
      {!flags.length && (
        <Alert role="status" severity="success" icon={<CheckCircleFilled aria-hidden="true" />}>
          {content.noFlags}
        </Alert>
      )}
      {flags.map((flag) => (
        <Alert
          key={flag.code}
          severity={flag.critical ? 'warning' : 'info'}
          icon={
            flag.critical ? (
              <WarningFilled aria-hidden="true" />
            ) : (
              <InfoCircleFilled aria-hidden="true" />
            )
          }
          action={
            canCorrect && flagSection(flag.code) ? (
              <Button
                variant="outlined"
                color="secondary"
                size="small"
                onClick={() => onCorrect(flagSection(flag.code))}
                // The theme squeezes buttons inside alerts to 2px of padding.
                sx={{ whiteSpace: 'nowrap', '&&&&': { px: 1.25, py: 0.5 } }}
              >
                {content.updateDetail}
              </Button>
            ) : undefined
          }
          sx={{ py: 2 }}
        >
          <AlertTitle>
            {flag.code === 'GRADE_MISMATCH' ? content.academicMismatch : content.reviewConcern}
          </AlertTitle>
          {flag.message}
        </Alert>
      ))}
      {canCorrect && (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          sx={{ gap: 2, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
        >
          <Typography color="text.secondary">{content.correctFactHint}</Typography>
          <Button variant="outlined" onClick={() => onCorrect()} sx={{ flexShrink: 0 }}>
            {content.correctFact}
          </Button>
        </Stack>
      )}
    </Stack>
  )
}
