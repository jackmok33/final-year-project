/** Correction popup controller rendered by AssessmentPage (fact correction creates a new run). */
import { Alert } from '@mui/material'
import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useCommandMutation } from '../../app/api'
import { applicationPath, matchesRouteScope } from '../../app/paths'
import { applicationIntakeYear } from '../../domain/intakes'
import { correctableFacts, sectionDocumentTypes } from '../../domain/corrections'
import { CorrectionForm, type CorrectionDraft } from '../../components/assessment/CorrectionForm'
import { ErrorNotice, Loading } from '../../components/shared/common'
import {
  isAssessmentReady,
  latestRun,
  sectionKeys,
  type AssessmentRun,
  type Citation,
  type Correction,
  type DocumentRecord,
  type SectionKey,
} from '../../domain/types'
import { useContent } from '../../hooks/useContent'
import { useLiveApplication } from '../../hooks/useLiveQuery'
import { useIsMounted } from '../../hooks/useIsMounted'
import { useWorkspace } from '../../hooks/useWorkspace'
import CustomizedDialog from '../../mantis/components/CustomizedDialog'

export function CorrectionPage({
  onClose,
  onSaved,
  readOnly = false,
}: {
  onClose?: () => void
  onSaved?: () => void
  readOnly?: boolean
} = {}) {
  const content = useContent('correctionPage')
  const routeParams = useParams()
  const { id = '' } = routeParams
  const [params] = useSearchParams()
  const { user, programmes, isLoading: workspaceLoading } = useWorkspace()
  const { currentData: data, error } = useLiveApplication(id)
  const [command, mutation] = useCommandMutation()
  const navigate = useNavigate()
  const run = data && latestRun(data.application)
  const selectedRun = data?.application.runs.find((candidate) => candidate.id === params.get('run'))
  const historic = readOnly || Boolean(selectedRun && selectedRun !== run)
  const app = data?.application
  const programme = programmes.find((candidate) => candidate.id === app?.programmeId)
  const scope = {
    programmeId: app?.programmeId ?? '',
    intakeYear: app && programme ? applicationIntakeYear(app, programme) : (app?.intakeYear ?? ''),
    batchId: app?.batchId,
  }
  const validScope = Boolean(
    app &&
    matchesRouteScope(routeParams, scope) &&
    (!routeParams.programmeId || programme) &&
    (routeParams.id === undefined || routeParams.id === app.id),
  )
  const canCorrect = Boolean(validScope && run && isAssessmentReady(run))
  const basePath = applicationPath({ ...scope, applicationId: app?.id ?? id })
  function close() {
    if (mutation.isLoading) return
    if (onClose) onClose()
    else if (validScope) navigate(`${basePath}?tab=flags`)
  }
  async function save(draft: CorrectionDraft) {
    if (!app || !run || !canCorrect || historic || mutation.isLoading) return false
    try {
      await command({
        op: 'correct',
        id: app.id,
        runId: run.id,
        section: draft.section,
        original: draft.original || null,
        value: draft.value,
        reason: draft.reason,
        documentId: draft.documentId,
        page: Number(draft.page),
      }).unwrap()
      return true
    } catch {
      return false
    }
  }
  return (
    <CustomizedDialog
      open
      title={content.correctExtractedFact}
      closeLabel={content.close}
      onClose={close}
      busy={mutation.isLoading}
    >
      {!data || (routeParams.programmeId && workspaceLoading) ? (
        error ? (
          <ErrorNotice error={error} />
        ) : (
          <Loading />
        )
      ) : !validScope ? (
        <ErrorNotice error={content.applicationUnavailable} />
      ) : historic ? (
        <Alert severity="info">{content.readOnly}</Alert>
      ) : !run || !canCorrect ? (
        <Alert severity="info">{content.extractionRequired}</Alert>
      ) : (
        <CorrectionEditor
          key={`${user?.id}:${data.application.id}:${run.id}`}
          run={run}
          corrections={data.application.corrections}
          documents={data.documents}
          initialSection={sectionKeys.find((key) => key === params.get('section'))}
          saving={mutation.isLoading}
          error={mutation.error ?? error}
          save={save}
          onSaved={() => {
            if (onSaved) onSaved()
            else if (onClose) onClose()
            else navigate(`${basePath}?tab=flags`)
          }}
          cancel={close}
        />
      )}
    </CustomizedDialog>
  )
}

// Keep the draft tied to the account, record and run in the page that owns it.
function CorrectionEditor({
  run,
  corrections,
  documents,
  initialSection,
  saving,
  error,
  save,
  onSaved,
  cancel,
}: {
  run: AssessmentRun
  corrections: Correction[]
  documents: DocumentRecord[]
  initialSection: SectionKey | undefined
  saving: boolean
  error?: unknown
  save: (draft: CorrectionDraft) => Promise<boolean>
  onSaved: () => void
  cancel: () => void
}) {
  const isMounted = useIsMounted()
  const sections = sectionKeys.filter((key) => run.sections.some((item) => item.key === key))
  /** Start from what the AI read and where, so only the wrong part needs retyping. */
  function startFrom(section: SectionKey, fact: Citation | undefined) {
    const source =
      documents.find((document) => document.id === fact?.documentId) ??
      documents.find((document) => document.type === sectionDocumentTypes[section]) ??
      documents.at(0)
    return {
      section,
      original: fact?.claim ?? '',
      value: fact?.claim ?? '',
      documentId: source?.id ?? '',
      page: String(fact && source?.id === fact.documentId ? fact.page : 1),
    }
  }
  const [draft, setDraft] = useState<CorrectionDraft>(() => {
    const section =
      initialSection && sections.includes(initialSection)
        ? initialSection
        : (sections.at(0) ?? 'academic')
    return { ...startFrom(section, correctableFacts(run, corrections, section).at(0)), reason: '' }
  })
  const facts = correctableFacts(run, corrections, draft.section)
  const source = documents.find((document) => document.id === draft.documentId)
  const page = Number(draft.page)
  const value = draft.value.trim()
  const valid = Boolean(
    source &&
    value &&
    value !== draft.original &&
    (draft.original || !facts.some((fact) => fact.claim === value)) &&
    Number.isInteger(page) &&
    page >= 1 &&
    page <= source.pages &&
    draft.reason.trim(),
  )
  function change(field: keyof CorrectionDraft, next: string) {
    if (field === 'section') {
      const section = next as SectionKey
      const fact = correctableFacts(run, corrections, section).at(0)
      setDraft({ ...startFrom(section, fact), reason: draft.reason })
    } else if (field === 'original') {
      const fact = facts.find((item) => item.claim === next)
      setDraft({ ...startFrom(draft.section, fact), reason: draft.reason })
    } else setDraft({ ...draft, [field]: next })
  }
  return (
    <CorrectionForm
      draft={draft}
      sections={sections}
      facts={facts}
      documents={documents}
      change={change}
      saving={saving}
      error={error}
      submit={async () => {
        if (!valid || saving) return
        const saved = await save({ ...draft, value })
        if (saved && isMounted()) onSaved()
      }}
      cancel={cancel}
      disabled={saving || !valid}
    />
  )
}
