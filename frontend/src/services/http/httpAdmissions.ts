/** Production AdmissionsService: maps queries and commands to the FastAPI REST API. */
import type { AdmissionsService } from '../admissions'
import type { Command, CommandResult, Query, QueryResult } from '../contracts'
import type { Dataset } from '../../domain/types'
import { batchSummaries } from '../../domain/batches'
import { intakeYears, normalizeIntakeYear, applicationIntakeYear } from '../../domain/intakes'
import { archives, uploads } from '../files/fileStaging'
import { backendRequest, currentAccountId, jsonRequest as json } from './backendSession'
import { workspaceResponse } from './workspaceResponse'

let pending:
  { userId: string | undefined; promise: Promise<Dataset & { subject: string }> } | undefined
function snapshot() {
  const userId = currentAccountId()
  if (pending && pending.userId === userId) return pending.promise
  const promise = backendRequest('/workspace')
    .then((response) => response.json())
    .then(workspaceResponse)
    .finally(() => {
      if (pending?.promise === promise) pending = undefined
    })
  pending = { userId, promise }
  return promise
}
function project(data: Dataset & { subject: string }, query: Query): QueryResult {
  const user = data.users.find((u) => u.id === data.subject)!
  switch (query.op) {
    case 'accounts':
      return data.users.map(({ id, name, email, active, roles }) => ({
        id,
        name,
        email,
        active,
        roles,
      }))
    case 'me':
      return user
    case 'users':
      if (!user.roles.includes('admin')) throw new Error('Administrator access is required.')
      return data.users
    case 'programmes':
      return data.programmes
    case 'programmeIntakes':
      return data.programmes.map((p) => ({
        programmeId: p.id,
        years: intakeYears(p, data.applications),
      }))
    case 'application': {
      const application = data.applications.find((a) => a.id === query.id)
      if (!application) throw new Error('Application not found.')
      return {
        application,
        documents: data.documents.filter((d) => d.applicationId === application.id),
        rubrics: data.rubrics.filter((r) => r.programmeId === application.programmeId),
      }
    }
    case 'batch': {
      const batch = data.batches?.find((b) => b.id === query.id)
      if (!batch) throw new Error('Upload batch not found.')
      return batchSummaries(data, batch.programmeId, batch.intakeYear).find(
        (b) => b.id === batch.id,
      )!
    }
    default: {
      const programme = data.programmes.find((p) => p.id === query.programmeId)
      if (!programme) throw new Error('Programme not found.')
      if (query.op === 'rubrics')
        return {
          rubrics: data.rubrics.filter((r) => r.programmeId === programme.id),
          activeId: data.activeRubricIds[programme.id],
        }
      if (query.op === 'batches')
        return batchSummaries(
          data,
          programme.id,
          normalizeIntakeYear(query.intakeYear) ?? query.intakeYear,
        )
      return data.applications
        .filter(
          (a) =>
            a.programmeId === programme.id &&
            (!query.intakeYear ||
              applicationIntakeYear(a, programme) ===
                (normalizeIntakeYear(query.intakeYear) ?? query.intakeYear)),
        )
        .map((a) => ({
          ...a,
          documentTypes: [
            ...new Set(data.documents.filter((d) => d.applicationId === a.id).map((d) => d.type)),
          ],
        }))
    }
  }
}

const accountChanged = 'Your signed-in account has changed. Reload the page.'

async function saved(path: string, init: RequestInit, userId: string) {
  if (currentAccountId() !== userId) throw new Error(accountChanged)
  const result: unknown = await (await backendRequest(path, init)).json()
  if (
    !result ||
    typeof result !== 'object' ||
    Array.isArray(result) ||
    ('id' in result && typeof result.id !== 'string') ||
    ('batchId' in result && typeof result.batchId !== 'string') ||
    ('temporaryPassword' in result && typeof result.temporaryPassword !== 'string')
  )
    throw new Error('The backend returned an invalid save response.')
  return result as CommandResult
}

async function mutate(command: Command, userId: string) {
  const save = (path: string, init: RequestInit) => saved(path, init, userId)
  switch (command.op) {
    case 'workspace':
      return save('/programmes', json('POST', { name: command.name }))
    case 'rubric': {
      const r = command.rubric
      return save(
        `/programmes/${encodeURIComponent(r.programmeId)}/criteria`,
        json('PUT', {
          expectedId: r.id,
          weights: r.weights,
          rejectBelow: r.rejectBelow,
          offerFrom: r.offerFrom,
          margin: r.margin,
          mandatoryRule: r.mandatoryRule,
        }),
      )
    }
    case 'user': {
      const u = command.user
      return save(
        u.id ? `/accounts/${encodeURIComponent(u.id)}` : '/accounts',
        json(u.id ? 'PUT' : 'POST', {
          name: u.name,
          email: u.email,
          roles: u.roles,
          active: u.active,
        }),
      )
    }
    case 'approveUser':
      return save(`/accounts/${encodeURIComponent(command.id)}/approval`, json('POST'))
    case 'rejectUser':
      return save(`/accounts/${encodeURIComponent(command.id)}/approval`, json('DELETE'))
    case 'issuePassword':
      return save(`/accounts/${encodeURIComponent(command.id)}/temporary-password`, json('POST'))
    case 'deleteApplicant':
      return save(
        `/applications/${encodeURIComponent(command.id)}`,
        json('DELETE', { confirmed: command.confirmed }),
      )
    case 'evaluate':
      return save(`/applications/${encodeURIComponent(command.id)}/evaluations`, json('POST'))
    case 'checkEnglishTest':
      return save(
        `/applications/${encodeURIComponent(command.id)}/english-test-checks`,
        json('POST'),
      )
    case 'correct':
      return save(
        `/applications/${encodeURIComponent(command.id)}/corrections`,
        json('POST', {
          runId: command.runId,
          section: command.section,
          original: command.original,
          value: command.value,
          reason: command.reason,
          documentId: command.documentId,
          page: command.page,
        }),
      )
    case 'decide':
      return save(
        `/applications/${encodeURIComponent(command.id)}/decisions`,
        json('POST', { runId: command.runId, outcome: command.outcome, reason: command.reason }),
      )
    case 'create': {
      const form = new FormData()
      const documents = command.uploads.map((part, index) => {
        const file = uploads.get(part.id)
        if (!file) throw new Error('Select the PDF files again.')
        form.append('file', file, file.name)
        return { type: part.type, fileIndex: index }
      })
      form.append(
        'manifest',
        JSON.stringify({
          candidate: command.candidate,
          intakeYear:
            command.intakeYear ??
            (await snapshot()).programmes.find((p) => p.id === command.programmeId)?.year,
          ...(command.batchId ? { batchId: command.batchId } : {}),
          documents,
        }),
      )
      return save(`/programmes/${encodeURIComponent(command.programmeId)}/applications`, {
        method: 'POST',
        body: form,
      })
    }
    case 'importBatch': {
      const archive = archives.get(command.archiveId)
      if (!archive) throw new Error('Select the ZIP file again.')
      const { readApplicantArchive } = await import('../files/zip')
      const applicants = await readApplicantArchive(archive)
      const form = new FormData()
      let index = 0
      const applications = applicants.map((applicant) => ({
        candidate: applicant.candidate,
        documents: applicant.documents.map((doc) => {
          form.append('file', doc.file, doc.file.name)
          return { type: doc.type, fileIndex: index++ }
        }),
      }))
      form.append(
        'manifest',
        JSON.stringify({ intakeYear: command.intakeYear, filename: archive.name, applications }),
      )
      return save(`/programmes/${encodeURIComponent(command.programmeId)}/batches`, {
        method: 'POST',
        body: form,
      })
    }
  }
}

function requireSession(userId: string | null): asserts userId is string {
  if (!userId || currentAccountId() !== userId) throw new Error('Sign in to continue.')
}
export const httpAdmissionsService: AdmissionsService = {
  async query<Q extends Query>(query: Q, userId: string | null): Promise<QueryResult<Q>> {
    requireSession(userId)
    const data = await snapshot()
    if (data.subject !== userId || currentAccountId() !== userId) throw new Error(accountChanged)
    return project(data, query) as QueryResult<Q>
  },
  async command(command, userId) {
    requireSession(userId)
    const result = await mutate(command, userId)
    if (['workspace', 'rubric', 'user', 'create', 'importBatch'].includes(command.op) && !result.id)
      throw new Error('The backend returned an invalid save response.')
    if (['create', 'importBatch'].includes(command.op) && !result.batchId)
      throw new Error('The backend returned an invalid save response.')
    if (command.op === 'issuePassword' && !result.temporaryPassword)
      throw new Error('The backend returned an invalid save response.')
    requireSession(userId)
    pending = undefined
    return result
  },
  async originalDocument(id, userId) {
    requireSession(userId)
    const response = await backendRequest(`/documents/${encodeURIComponent(id)}`)
    if (response.headers.get('content-type')?.split(';')[0] !== 'application/pdf')
      throw new Error('The backend did not return a PDF.')
    const blob = await response.blob()
    requireSession(userId)
    return blob
  },
}
