/** Admin service health: whether the server, AI model and assessment worker are running. */
import ReloadOutlined from '@ant-design/icons/ReloadOutlined'
import DatabaseOutlined from '@ant-design/icons/DatabaseOutlined'
import RobotOutlined from '@ant-design/icons/RobotOutlined'
import ToolOutlined from '@ant-design/icons/ToolOutlined'
import UnorderedListOutlined from '@ant-design/icons/UnorderedListOutlined'
import { Alert, Box, Button, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useServiceStatusQuery } from '../../app/api'
import { ErrorNotice, Loading, Page } from '../../components/shared/common'
import { useContent } from '../../hooks/useContent'
import Avatar from '../../mantis/components/Avatar'
import MainCard from '../../mantis/components/MainCard'
import type { ServiceStatus } from '../../services/contracts'

export function ServiceHealthPage() {
  const content = useContent('serviceHealthPage')
  const {
    currentData: status,
    isFetching,
    error,
    fulfilledTimeStamp,
    refetch,
  } = useServiceStatusQuery(undefined, { refetchOnMountOrArgChange: true })

  return (
    <Page
      title={content.title}
      breadcrumbs={[
        { title: content.administration, to: '/admin' },
        { title: content.title, to: '/admin/health' },
      ]}
      subtitle={content.subtitle}
      actions={
        <Button
          variant="outlined"
          startIcon={<ReloadOutlined aria-hidden="true" />}
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          {isFetching ? content.checking : content.refresh}
        </Button>
      }
    >
      {isFetching ? (
        <Loading />
      ) : (
        <MainCard title={content.services}>
          <ErrorNotice error={error} />
          {!error && status && <StatusDetails status={status} />}
          {!error && fulfilledTimeStamp !== undefined && (
            <Typography color="text.secondary" sx={{ mt: 3 }}>
              {content.checkedAt(fulfilledTimeStamp)}
            </Typography>
          )}
        </MainCard>
      )}
    </Page>
  )
}

function StatusDetails({ status: { model, worker, queue } }: { status: ServiceStatus }) {
  const content = useContent('serviceHealthPage')
  return (
    <Stack spacing={2}>
      {model === 'unavailable' && <Alert severity="error">{content.modelUnavailable}</Alert>}
      {model === 'not configured' && <Alert severity="info">{content.modelNotConfigured}</Alert>}
      {worker === 'not responding' && queue.oldestWaitingSince && (
        <Alert severity="error">{content.workerNotResponding(queue.oldestWaitingSince)}</Alert>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
        <StatusItem label={content.server} value={content.available} icon={<DatabaseOutlined />} />
        <StatusItem label={content.model} value={content.models[model]} icon={<RobotOutlined />} />
        <StatusItem
          label={content.worker}
          value={content.workers[worker]}
          icon={<ToolOutlined />}
        />
        <StatusItem
          label={content.queue}
          value={content.queueSize(queue.waiting, queue.running)}
          icon={<UnorderedListOutlined />}
        />
      </Box>
    </Stack>
  )
}

function StatusItem({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return (
    <MainCard content={false} sx={{ p: 2 }}>
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center' }}>
        <Avatar aria-hidden="true" variant="rounded">
          {icon}
        </Avatar>
        <Box component="dl" sx={{ minWidth: 0, m: 0 }}>
          <Typography component="dt" variant="body2" color="text.secondary">
            {label}
          </Typography>
          <Typography component="dd" variant="subtitle1" sx={{ m: 0 }}>
            {value}
          </Typography>
        </Box>
      </Stack>
    </MainCard>
  )
}
