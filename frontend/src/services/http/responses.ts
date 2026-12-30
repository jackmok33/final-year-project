/** Checks each server response before its values reach the Redux store or a screen. */
import { z } from 'zod'
import {
  documentTypes,
  englishBandKeys,
  sectionKeys,
  tutorOutcomes,
  type Application,
  type ApplicationListItem,
  type EnglishTestCheck,
  type NumberedBatch,
  type Programme,
  type Rubric,
  type User,
} from '../../domain/types'
import type { ApplicationDetail, ServiceStatus } from '../contracts'

/** The server sends null for a value it does not have; screens use undefined. */
const optional = <T extends z.ZodType>(schema: T) =>
  schema.nullish().transform((value) => value ?? undefined)
const timestamp = z.string().refine((value) => Number.isFinite(Date.parse(value)))
const score = z.number().min(0).max(100)
const outcome = z.enum([...tutorOutcomes, 'Offer', 'Further review'])
const runStatus = z.enum(['queued', 'running', 'awaiting review', 'completed', 'failed'])

const user: z.ZodType<User> = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  roles: z.array(z.enum(['tutor', 'admin'])),
  programmeIds: z.array(z.string()),
  canPublishCriteria: z.boolean(),
  active: z.boolean(),
  pending: z.boolean(),
  centralAdmin: z.boolean(),
  createdAt: timestamp,
})

const programme: z.ZodType<Programme & { intakeYears: string[] }> = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  year: z.string(),
  department: z.string(),
  description: z.string(),
  createdBy: z.string(),
  intakeYears: z.array(z.string()),
})

const rubric: z.ZodType<Rubric> = z.object({
  id: z.string(),
  programmeId: z.string(),
  version: z.string(),
  createdAt: timestamp,
  weights: z.object({
    academic: score,
    cv: score,
    statement: score,
    references: score.optional(),
  }),
  rejectBelow: score,
  offerFrom: score,
  margin: score,
  mandatoryRule: z.string(),
})

const batch: z.ZodType<NumberedBatch> = z.object({
  id: z.string(),
  programmeId: z.string(),
  intakeYear: z.string(),
  filename: z.string(),
  source: z.enum(['zip', 'existing']),
  uploadedAt: timestamp,
  sequence: z.int().min(1),
})

const document = z.object({
  id: z.string(),
  applicationId: z.string(),
  type: z.enum(documentTypes),
  name: z.string(),
  size: z.number().positive(),
  pages: z.int().min(1),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
})

const flags = z.array(z.object({ code: z.string(), message: z.string(), critical: z.boolean() }))

const applicationFields = {
  id: z.string(),
  candidate: z.string(),
  programmeId: z.string(),
  intakeYear: z.string(),
  batchId: optional(z.string()),
  submittedAt: timestamp,
  fixture: optional(z.enum(['review', 'offer', 'reject', 'missing', 'failed'])),
}

const applicationListItem: z.ZodType<ApplicationListItem> = z.object({
  ...applicationFields,
  documentTypes: z.array(z.enum(documentTypes)),
  runs: z.array(
    z.object({
      id: z.string(),
      rubricId: z.string(),
      status: runStatus,
      overall: score.nullable(),
      recommendation: outcome,
      flags,
    }),
  ),
  decisions: z.array(z.object({ runId: z.string(), outcome })),
})

const citation = z.object({
  documentId: z.string(),
  page: z.int().min(1),
  claim: z.string(),
  tutorCorrection: z.boolean().optional(),
})

const run = z
  .object({
    id: z.string(),
    applicationId: z.string(),
    rubricId: z.string(),
    startedAt: timestamp,
    finishAt: timestamp,
    status: runStatus,
    sections: z.array(
      z.object({
        key: z.enum(sectionKeys),
        score: score.nullable(),
        explanation: z.string(),
        uncertainty: z.string(),
        citations: z.array(citation),
      }),
    ),
    overall: score.nullable(),
    recommendation: outcome,
    justification: z.object({
      summary: z.string(),
      citations: z.array(citation),
      rules: z.array(z.string()),
    }),
    flags,
    extractedGrade: score.nullable(),
    parentRunId: optional(z.string()),
    error: optional(z.string()),
    simulated: z.boolean(),
    evaluationSource: optional(z.enum(['fastapi-mock', 'qwen-langgraph'])),
  })
  // A score must say where it came from: written for a sample, or produced by the model.
  .refine((value) => value.simulated || value.evaluationSource === 'qwen-langgraph')

const band = z.number().min(0).max(9).multipleOf(0.5)
const englishCheckFields = {
  id: z.string(),
  documentId: z.string(),
  page: z.literal(1),
  ruleVersion: z.string(),
}
const englishResult = z
  .object({
    ...(Object.fromEntries(englishBandKeys.map((key) => [key, band.nullable()])) as Record<
      (typeof englishBandKeys)[number],
      z.ZodNullable<typeof band>
    >),
    outcome: z.enum(['meets_requirement', 'below_requirement', 'needs_review']),
    reason: z
      .enum([
        'unsupported_report',
        'unreadable_report',
        'invalid_output',
        'missing_bands',
        'inconsistent_bands',
      ])
      .nullable(),
    testType: z.literal('IELTS Academic').nullable(),
    testDate: z.iso.date().nullable(),
  })
  // A pass or fail needs a recognised test with every band; a review needs a reason.
  .refine((value) =>
    value.outcome === 'needs_review'
      ? value.reason !== null
      : value.reason === null &&
        value.testType !== null &&
        englishBandKeys.every((key) => value[key] !== null),
  )
const englishTestCheck: z.ZodType<EnglishTestCheck> = z.discriminatedUnion('status', [
  z.object({
    ...englishCheckFields,
    status: z.enum(['queued', 'running']),
    result: z.null(),
    error: z.null(),
  }),
  z.object({
    ...englishCheckFields,
    status: z.literal('completed'),
    result: englishResult,
    error: z.null(),
  }),
  z.object({
    ...englishCheckFields,
    status: z.literal('failed'),
    result: z.null(),
    error: z.enum([
      'interrupted',
      'unavailable',
      'timeout',
      'source_unavailable',
      'processing_error',
    ]),
  }),
])

const application: z.ZodType<Application> = z.object({
  ...applicationFields,
  documentIds: z.array(z.string()),
  englishTestCheck: englishTestCheck.nullish(),
  runs: z.array(run),
  corrections: z.array(
    z.object({
      id: z.string(),
      runId: z.string(),
      section: z.enum(sectionKeys),
      original: z.string().nullable(),
      value: z.string(),
      reason: z.string(),
      citation,
      actor: z.string(),
      at: timestamp,
    }),
  ),
  decisions: z.array(
    z.object({
      id: z.string(),
      runId: z.string(),
      recommendation: outcome,
      outcome,
      reason: z.string(),
      actor: z.string(),
      at: timestamp,
    }),
  ),
})

/** Every score, correction and decision must belong to this applicant and cite a real page. */
function isConsistent({ application: app, documents, rubrics }: ApplicationDetail): boolean {
  const sources = new Map(documents.map((item) => [item.id, item]))
  const runs = new Set(app.runs.map((item) => item.id))
  const citations = [
    ...app.runs.flatMap((item) => [
      ...item.sections.flatMap((section) => section.citations),
      ...item.justification.citations,
    ]),
    ...app.corrections.map((item) => item.citation),
  ]
  const report = app.englishTestCheck?.documentId
  return (
    documents.every((item) => item.applicationId === app.id) &&
    app.documentIds.length === sources.size &&
    app.documentIds.every((id) => sources.has(id)) &&
    app.runs.every(
      (item) =>
        item.applicationId === app.id && rubrics.some((saved) => saved.id === item.rubricId),
    ) &&
    [...app.corrections, ...app.decisions].every((item) => runs.has(item.runId)) &&
    citations.every((item) => item.page <= (sources.get(item.documentId)?.pages ?? 0)) &&
    (!report || sources.get(report)?.type === 'english_test')
  )
}

export const responses = {
  user,
  users: z.array(user),
  programmes: z.array(programme),
  criteria: z.object({ rubrics: z.array(rubric), activeId: optional(z.string()) }),
  batch,
  batches: z.array(batch),
  applications: z.array(applicationListItem),
  application: z
    .object({ application, documents: z.array(document), rubrics: z.array(rubric) })
    .refine(isConsistent),
  serviceStatus: z.object({
    model: z.enum(['available', 'unavailable', 'not configured']),
    worker: z.enum(['working', 'idle', 'waiting for model', 'not responding']),
    queue: z.object({
      waiting: z.int().min(0),
      running: z.int().min(0),
      oldestWaitingSince: timestamp.nullable(),
    }),
  }) satisfies z.ZodType<ServiceStatus>,
  saved: z.object({
    id: z.string().optional(),
    batchId: z.string().optional(),
    temporaryPassword: z.string().optional(),
  }),
}
