/** Admin service health: probes the FastAPI /health endpoint and shows the result. */
import ReloadOutlined from '@ant-design/icons/ReloadOutlined'
import ApiOutlined from '@ant-design/icons/ApiOutlined'
import DatabaseOutlined from '@ant-design/icons/DatabaseOutlined'
import ExperimentOutlined from '@ant-design/icons/ExperimentOutlined'
import RobotOutlined from '@ant-design/icons/RobotOutlined'
import { Alert, Box, Button, Chip, Stack, Typography } from '@mui/material'
import { useBackendHealthQuery } from '../../app/api'
import { ErrorNotice, Loading, Page } from '../../components/shared/common'
import { useContent } from '../../hooks/useContent'
import Avatar from '../../mantis/components/Avatar'
import MainCard from '../../mantis/components/MainCard'

export function ServiceHealthPage() {
  const content = useContent('serviceHealthPage')
  const {
    currentData: report,
    isFetching,
    error,
    refetch,
  } = useBackendHealthQuery(undefined, {
    refetchOnMountOrArgChange: true,
  })
  const available = report?.state === 'available'
  const status = available
    ? content.available
    : report?.state === 'unavailable'
      ? content.unavailable
      : content.notConfigured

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
      <ErrorNotice error={error} />
      {isFetching ? (
        <Loading />
      ) : report ? (
        <MainCard
          title={content.backend}
          secondary={
            <Chip
              label={status}
              variant="combined"
              color={available ? 'success' : report.state === 'unavailable' ? 'error' : 'default'}
            />
          }
        >
          {report.state === 'not-configured' && <Alert severity="info">{content.noBackend}</Alert>}
          {report.state === 'unavailable' && <Alert severity="error">{report.error}</Alert>}
          {report.state === 'available' && (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                gap: 2,
              }}
            >
              {(
                [
                  [content.service, report.health.service, <ApiOutlined key="service" />],
                  [content.mode, content.mockMode, <ExperimentOutlined key="mode" />],
                  [content.database, content.notConfigured, <DatabaseOutlined key="database" />],
                  [content.inference, content.notConfigured, <RobotOutlined key="inference" />],
                ] as const
              ).map(([label, value, icon]) => (
                <Stack
                  key={label}
                  direction="row"
                  sx={{
                    gap: 1.5,
                    alignItems: 'center',
                    p: 2,
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                  }}
                >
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
              ))}
            </Box>
          )}
          <Typography color="text.secondary" sx={{ mt: 3 }}>
            {content.checkedAt(report.checkedAt)}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {content.scope}
          </Typography>
        </MainCard>
      ) : null}
    </Page>
  )
}
