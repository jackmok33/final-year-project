/** Evidence summary grid grouped by category for the AI recommendation tab. */
import BookOutlined from '@ant-design/icons/BookOutlined'
import FileTextOutlined from '@ant-design/icons/FileTextOutlined'
import GlobalOutlined from '@ant-design/icons/GlobalOutlined'
import LaptopOutlined from '@ant-design/icons/LaptopOutlined'
import ProjectOutlined from '@ant-design/icons/ProjectOutlined'
import ReadOutlined from '@ant-design/icons/ReadOutlined'
import SolutionOutlined from '@ant-design/icons/SolutionOutlined'
import { Box, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import type { EnglishTestResult } from '../../domain/types'
import type { EvidenceGroup } from '../../services/presentation/applicantPresentation'
import { useContent } from '../../hooks/useContent'
import Avatar from '../../mantis/components/Avatar'
import MainCard from '../../mantis/components/MainCard'
import { EnglishTestFacts } from './EnglishTestFacts'

const icons: Record<EvidenceGroup['key'], ReactNode> = {
  education: <ReadOutlined />,
  references: <SolutionOutlined />,
  transcript: <FileTextOutlined />,
  publications: <BookOutlined />,
  projects: <ProjectOutlined />,
  work: <LaptopOutlined />,
}

function CategoryHeading({ icon, children }: { icon: ReactNode; children: string }) {
  return (
    <Stack direction="row" sx={{ gap: 1.25, alignItems: 'center', mb: 2 }}>
      <Avatar aria-hidden="true" variant="rounded" size="sm">
        {icon}
      </Avatar>
      <Typography variant="h5" component="h3">
        {children}
      </Typography>
    </Stack>
  )
}

export function EvidenceSummary({
  groups,
  englishResult,
}: {
  groups: EvidenceGroup[]
  englishResult?: EnglishTestResult
}) {
  const content = useContent('evidenceSummary')
  return (
    <MainCard title={content.evidence} darkTitle contentSX={{ p: { xs: 2.5, md: 3 } }}>
      {!englishResult && !groups.length ? (
        <Typography color="text.secondary">{content.noEvidence}</Typography>
      ) : (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
            gap: 2.5,
          }}
        >
          {englishResult && (
            <MainCard contentSX={{ p: 2.5 }} sx={{ minWidth: 0 }}>
              <CategoryHeading icon={<GlobalOutlined />}>{content.english}</CategoryHeading>
              <EnglishTestFacts result={englishResult} />
            </MainCard>
          )}
          {groups.map((group) => (
            <MainCard key={group.key} contentSX={{ p: 2.5 }} sx={{ minWidth: 0 }}>
              <CategoryHeading icon={icons[group.key]}>{content[group.key]}</CategoryHeading>
              <Stack spacing={2}>
                {group.entries.map((entry, i) => (
                  <Box key={i}>
                    {entry.map((line, j) => (
                      <Typography key={j} sx={{ lineHeight: 1.8, overflowWrap: 'anywhere' }}>
                        {line}
                      </Typography>
                    ))}
                  </Box>
                ))}
              </Stack>
            </MainCard>
          ))}
        </Box>
      )}
    </MainCard>
  )
}
