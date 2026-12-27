/** View documents tab rendered by AssessmentPage: document/page selection and PDF viewer. */
import { Button, Box, Stack, Typography } from '@mui/material'
import LeftOutlined from '@ant-design/icons/LeftOutlined'
import RightOutlined from '@ant-design/icons/RightOutlined'
import DownloadOutlined from '@ant-design/icons/DownloadOutlined'
import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useApplicationQuery } from '../../app/api'
import { matchesRouteScope } from '../../app/paths'
import { useAppSelector } from '../../hooks/redux'
import { ErrorNotice, Loading } from '../../components/shared/common'
import { DocumentNavigation } from '../../components/evidence/DocumentNavigation'
import { PdfViewer } from '../../components/evidence/PdfViewer'
import { downloadBlob } from '../../components/shared/files'
import { latestRun } from '../../domain/types'
import { admissionsService } from '../../services/admissions'
import { errorMessage } from '../../services/errors'
import { useContent } from '../../hooks/useContent'
import { useWorkspace } from '../../hooks/useWorkspace'
import { applicationIntakeYear } from '../../domain/intakes'
import MainCard from '../../mantis/components/MainCard'

export function EvidencePage() {
  const content = useContent('evidencePage')
  const routeParams = useParams()
  const { id = '' } = routeParams
  const { programmes, isLoading: workspaceLoading } = useWorkspace()
  const [params, setParams] = useSearchParams()
  const { currentData: data, error } = useApplicationQuery(id)
  const userId = useAppSelector((s) => s.session.userId)
  const [downloadError, setDownloadError] = useState('')
  if (!data) return error ? <ErrorNotice error={error} /> : <Loading />
  const app = data.application
  const programme = programmes.find((candidate) => candidate.id === app.programmeId)
  if (routeParams.programmeId && workspaceLoading) return <Loading />
  if (
    !matchesRouteScope(routeParams, {
      programmeId: app.programmeId,
      intakeYear: programme ? applicationIntakeYear(app, programme) : (app.intakeYear ?? ''),
      batchId: app.batchId,
    }) ||
    (routeParams.programmeId && !programme) ||
    (routeParams.id !== undefined && routeParams.id !== app.id)
  )
    return <ErrorNotice error={content.applicationUnavailable} />
  const doc = params.has('document')
    ? data.documents.find((d) => d.id === params.get('document'))
    : (data.documents.find((d) => d.type === 'transcript') ?? data.documents[0])
  const page = Number(
    params.get('page') ?? (doc?.type === 'transcript' ? Math.min(2, doc.pages) : 1),
  )
  const run = params.has('run')
    ? data.application.runs.find((r) => r.id === params.get('run'))
    : latestRun(data.application)
  const valid =
    doc && Number.isInteger(page) && page >= 1 && page <= doc.pages && (!params.has('run') || !!run)
  const changePage = (next: number) => {
    if (doc) setParams({ document: doc.id, page: String(next), ...(run ? { run: run.id } : {}) })
  }
  async function download() {
    if (!doc) return
    setDownloadError('')
    try {
      downloadBlob(await admissionsService.originalDocument(doc.id, userId), doc.name)
    } catch (error) {
      setDownloadError(errorMessage(error))
    }
  }
  return (
    <Box sx={{ minWidth: 0 }}>
      <ErrorNotice error={downloadError} />
      {!valid ? (
        <ErrorNotice error={content.invalidCitationMessage} />
      ) : (
        <MainCard
          title={doc.name}
          secondary={
            <Button
              variant="outlined"
              onClick={() => void download()}
              aria-label={content.downloadOriginal}
              startIcon={<DownloadOutlined aria-hidden="true" />}
            >
              {content.downloadOriginal}
            </Button>
          }
        >
          <Stack spacing={3}>
            <DocumentNavigation
              documents={data.documents}
              doc={doc}
              page={page}
              onDocumentChange={(document) =>
                setParams({ document, page: '1', ...(run ? { run: run.id } : {}) })
              }
              changePage={changePage}
            />
            <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Button
                variant="outlined"
                color="secondary"
                startIcon={<LeftOutlined aria-hidden="true" />}
                disabled={page <= 1}
                onClick={() => changePage(page - 1)}
              >
                {content.previousPage}
              </Button>
              <Typography variant="body2">{content.pagePosition(page, doc.pages)}</Typography>
              <Button
                variant="outlined"
                color="secondary"
                endIcon={<RightOutlined aria-hidden="true" />}
                disabled={page >= doc.pages}
                onClick={() => changePage(page + 1)}
              >
                {content.nextPage}
              </Button>
            </Stack>
            <PdfViewer key={doc.id} document={doc} page={page} userId={userId} />
          </Stack>
        </MainCard>
      )}
    </Box>
  )
}
