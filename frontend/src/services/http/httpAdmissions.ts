/** Production AdmissionsService: maps queries and commands to the FastAPI REST API. */
import type { z } from 'zod'
import type { AdmissionsService } from '../admissions'
import type { Command, CommandResult, Query, QueryResult, QueryResults } from '../contracts'
import { batchSummaries } from '../../domain/batches'
import { intakeYears, normalizeIntakeYear } from '../../domain/intakes'
import { archives, uploads } from '../files/fileStaging'
import { backendRequest, currentAccountId, jsonRequest as json } from './backendSession'
import { responses } from './responses'

const accountChanged = 'Your signed-in account has changed. Reload the page.'
const invalidSave = 'The backend returned an invalid save response.'

/** Requests on their way, so components that need the same data at once share one request. */
const inFlight = new Map<string, Promise<unknown>>()

async function read<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const key = `${currentAccountId()} ${path}`
  let request = inFlight.get(key)
  if (!request) {
    request = backendRequest(path)
      .then((response) => response.json())
      .finally(() => {
        if (inFlight.get(key) === request) inFlight.delete(key)
      })
    inFlight.set(key, request)
  }
  const result = schema.safeParse(await request)
  if (!result.success) throw new Error('The backend returned an unexpected response.')
  return result.data
}

const programmePath = (id: string, part: string) => `/programmes/${encodeURIComponent(id)}/${part}`
const readProgrammes = () => read('/programmes', responses.programmes)
const readApplications = (programmeId: string) =>
  read(programmePath(programmeId, 'applications'), responses.applications)

type Reads = {
  [Op in Query['op']]: (query: Extract<Query, { op: Op }>) => Promise<QueryResults[Op]>
}
const reads: Reads = {
  me: () => read('/me', responses.user),
  users: () => read('/accounts', responses.users),
  programmes: readProgrammes,
  programmeIntakes: async () =>
    (await readProgrammes()).map((programme) => ({
      programmeId: programme.id,
      years: intakeYears(
        programme,
        programme.intakeYears.map((intakeYear) => ({ programmeId: programme.id, intakeYear })),
      ),
    })),
  rubrics: ({ programmeId }) => read(programmePath(programmeId, 'criteria'), responses.criteria),
  applications: ({ programmeId }) => readApplications(programmeId),
  application: ({ id }) => read(`/applications/${encodeURIComponent(id)}`, responses.application),
  batch: ({ id }) => read(`/batches/${encodeURIComponent(id)}`, responses.batch),
  batches: async ({ programmeId, intakeYear }) => {
    const [batches, applications] = await Promise.all([
      read(programmePath(programmeId, 'batches'), responses.batches),
      readApplications(programmeId),
    ])
    const year = normalizeIntakeYear(intakeYear) ?? intakeYear
    return batchSummaries(
      batches.filter((batch) => batch.intakeYear === year),
      applications,
    )
  },
  serviceStatus: () => read('/service-status', responses.serviceStatus),
}

async function saved(path: string, init: RequestInit, userId: string): Promise<CommandResult> {
  if (currentAccountId() !== userId) throw new Error(accountChanged)
  const result = responses.saved.safeParse(await (await backendRequest(path, init)).json())
  if (!result.success) throw new Error(invalidSave)
  return result.data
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
            (await readProgrammes()).find((p) => p.id === command.programmeId)?.year,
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
/** A saved record that the next screen cannot open without. */
const requiredResult: Partial<Record<Command['op'], (keyof CommandResult)[]>> = {
  workspace: ['id'],
  rubric: ['id'],
  user: ['id'],
  create: ['id', 'batchId'],
  importBatch: ['id', 'batchId'],
  issuePassword: ['temporaryPassword'],
}

export const httpAdmissionsService: AdmissionsService = {
  async query<Q extends Query>(query: Q, userId: string | null): Promise<QueryResult<Q>> {
    requireSession(userId)
    const readQuery = reads[query.op] as (query: Q) => Promise<QueryResult<Q>>
    const result = await readQuery(query)
    if (currentAccountId() !== userId) throw new Error(accountChanged)
    return result
  },
  async command(command, userId) {
    requireSession(userId)
    const result = await mutate(command, userId)
    if (requiredResult[command.op]?.some((key) => !result[key])) throw new Error(invalidSave)
    requireSession(userId)
    // A read that started before this save may hold the old values.
    inFlight.clear()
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
