/** AI recommendation tab body: rationale paragraphs and evidence summary. */
import BulbOutlined from '@ant-design/icons/BulbOutlined'
import { Alert, Stack, Typography } from '@mui/material'
import type { AssessmentRun, EnglishTestResult } from '../../domain/types'
import type { EvidenceGroup } from '../../services/presentation/applicantPresentation'
import { useContent } from '../../hooks/useContent'
import MainCard from '../../mantis/components/MainCard'
import { EvidenceSummary } from './EvidenceSummary'

export function RecommendationPanel({
  run,
  groups,
  englishResult,
}: {
  run?: AssessmentRun
  groups: EvidenceGroup[]
  englishResult?: EnglishTestResult
}) {
  const content = useContent('recommendationPanel')
  return (
    <Stack spacing={2.75}>
      {run ? (
        <MainCard
          title={
            <Stack direction="row" sx={{ gap: 1, alignItems: 'center' }}>
              <BulbOutlined aria-hidden="true" />
              {content.why}
            </Stack>
          }
          darkTitle
          contentSX={{ p: { xs: 2.5, md: 3 } }}
        >
          <Typography sx={{ lineHeight: 1.8, whiteSpace: 'pre-line' }}>
            {run.justification.summary}
          </Typography>
        </MainCard>
      ) : (
        <Alert role="status" severity="info">
          {content.uploadDescription}
        </Alert>
      )}
      {(run || englishResult) && (
        <EvidenceSummary groups={run ? groups : []} englishResult={englishResult} />
      )}
    </Stack>
  )
}
