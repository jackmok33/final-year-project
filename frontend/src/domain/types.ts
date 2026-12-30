/** Core domain types (users, programmes, applications, runs, decisions) and outcome helpers. */
export const tutorOutcomes = ['Unconditional', 'Conditional', 'Reject'] as const
export type TutorOutcome = (typeof tutorOutcomes)[number]
export type DecisionOutcome = TutorOutcome | 'Pending'
/** Earlier saved Offer/Further review records remain readable without reinterpreting them. */
export type Outcome = TutorOutcome | 'Offer' | 'Further review'

export function isTutorOutcome(outcome: Outcome | undefined): outcome is TutorOutcome {
  return tutorOutcomes.some((value) => value === outcome)
}

/** Pending includes older decisions whose offer type has not been recorded. */
export function decisionOutcome(outcome: Outcome | undefined): DecisionOutcome {
  return isTutorOutcome(outcome) ? outcome : 'Pending'
}
export type Workflow = 'queued' | 'running' | 'awaiting review' | 'completed' | 'failed'
export const coreDocumentTypes = ['transcript', 'cv', 'statement'] as const
export const documentTypes = [
  ...coreDocumentTypes,
  'application_form',
  'english_test',
  'reference',
] as const
export type DocumentType = (typeof documentTypes)[number]
export type ApplicantReadiness = 'ready' | 'missing'

/** Document readiness is independent of assessment progress and tutor decisions. */
export function applicantReadiness(presentTypes: readonly DocumentType[]): ApplicantReadiness {
  return documentTypes.every((type) => presentTypes.includes(type)) ? 'ready' : 'missing'
}

export const legacySectionKeys = ['academic', 'cv', 'statement'] as const
export const sectionKeys = [...legacySectionKeys, 'references'] as const
export type SectionKey = (typeof sectionKeys)[number]
export type SectionWeights = Record<(typeof legacySectionKeys)[number], number> &
  Partial<Record<'references', number>>
export interface User {
  id: string
  name: string
  email: string
  roles: ('tutor' | 'admin')[]
  /** Compatibility projection of courses owned by this tutor. */
  programmeIds: string[]
  canPublishCriteria: boolean
  active: boolean
  /** Requested by the person themselves and waiting for an administrator. */
  pending?: boolean
  /** The one account that manages other administrators. */
  centralAdmin?: boolean
  createdAt?: string
}
export interface Programme {
  id: string
  name: string
  code: string
  year: string
  department: string
  description: string
  /** Sole owner; optional only for legacy records that had no assigned tutor. */
  createdBy?: string
}
export interface Rubric {
  id: string
  programmeId: string
  version: string
  createdAt: string
  weights: SectionWeights
  rejectBelow: number
  offerFrom: number
  margin: number
  mandatoryRule: string
}
export interface DocumentRecord {
  id: string
  applicationId: string
  type: DocumentType
  name: string
  size: number
  pages: number
  hash: string
}
export interface Citation {
  documentId: string
  page: number
  claim: string
  /** Set when the fact came from a tutor's correction instead of the document text. */
  tutorCorrection?: boolean
}
export interface SectionScore {
  key: SectionKey
  score: number | null
  explanation: string
  uncertainty: string
  citations: Citation[]
}
export interface ReviewFlag {
  code: string
  message: string
  critical: boolean
}
export interface Justification {
  summary: string
  citations: Citation[]
  rules: string[]
}
export interface AssessmentRun {
  id: string
  applicationId: string
  rubricId: string
  startedAt: string
  finishAt: string
  status: Workflow
  sections: SectionScore[]
  overall: number | null
  recommendation: Outcome
  justification: Justification
  flags: ReviewFlag[]
  extractedGrade: number | null
  parentRunId?: string
  error?: string
  simulated: boolean
  evaluationSource?: 'fastapi-mock' | 'qwen-langgraph'
}
export interface Correction {
  id: string
  runId: string
  section: SectionKey
  /** What the AI read; null when the tutor added a fact it had missed. */
  original: string | null
  value: string
  reason: string
  citation: Citation
  actor: string
  at: string
}

function hasUnavailableAssessment(run: RunSummary): boolean {
  return run.flags.some((flag) => flag.code === 'BACKEND_UNAVAILABLE')
}

/** The AI is still working on this applicant, so the result will change by itself. */
export function isAssessing(app: {
  runs: RunSummary[]
  englishTestCheck?: EnglishTestCheck | null
}): boolean {
  return [latestRun(app)?.status, app.englishTestCheck?.status].some(
    (status) => status === 'queued' || status === 'running',
  )
}

/** Processing, failed and unavailable runs must never appear as completed assessments. */
export function isAssessmentReady(run: RunSummary | undefined): boolean {
  return Boolean(
    run && !['queued', 'running', 'failed'].includes(run.status) && !hasUnavailableAssessment(run),
  )
}

/** Prototype display adapter; retain the original mock/legacy result in storage. */
export function aiRecommendation(run: RunSummary | undefined): TutorOutcome | undefined {
  if (!run || !isAssessmentReady(run)) return undefined
  if (run.recommendation === 'Offer') return 'Unconditional'
  if (run.recommendation === 'Further review') return 'Conditional'
  return run.recommendation
}
export interface Decision {
  id: string
  runId: string
  recommendation: Outcome
  outcome: Outcome
  reason: string
  actor: string
  at: string
}
export const englishBandKeys = ['overall', 'listening', 'reading', 'writing', 'speaking'] as const
export type EnglishBand = (typeof englishBandKeys)[number]
export type EnglishReviewReason =
  | 'unsupported_report'
  | 'unreadable_report'
  | 'invalid_output'
  | 'missing_bands'
  | 'inconsistent_bands'

export interface EnglishTestResult extends Record<EnglishBand, number | null> {
  outcome: 'meets_requirement' | 'below_requirement' | 'needs_review'
  reason: EnglishReviewReason | null
  testType: 'IELTS Academic' | null
  testDate: string | null
}

export interface EnglishTestCheck {
  id: string
  status: 'queued' | 'running' | 'completed' | 'failed'
  documentId: string
  page: number
  ruleVersion: string
  result: EnglishTestResult | null
  error:
    'interrupted' | 'unavailable' | 'timeout' | 'source_unavailable' | 'processing_error' | null
}

export interface Application {
  englishTestCheck?: EnglishTestCheck | null
  id: string
  candidate: string
  programmeId: string
  intakeYear?: string
  batchId?: string
  submittedAt: string
  documentIds: string[]
  fixture?: 'review' | 'offer' | 'reject' | 'missing' | 'failed'
  runs: AssessmentRun[]
  corrections: Correction[]
  decisions: Decision[]
}
/** The parts of a run that decide how a result is shown, in a list or on its own page. */
export type RunSummary = Pick<
  AssessmentRun,
  'id' | 'rubricId' | 'status' | 'overall' | 'recommendation' | 'flags'
>
export type DecisionSummary = Pick<Decision, 'runId' | 'outcome'>
/** A complete application or a list row. Results are in order, latest last. */
export interface ReviewedApplication {
  runs: RunSummary[]
  decisions: DecisionSummary[]
}
/** One row of the applicant list. It holds only the latest run and decision. */
export interface ApplicationListItem
  extends
    ReviewedApplication,
    Pick<
      Application,
      'id' | 'candidate' | 'programmeId' | 'intakeYear' | 'batchId' | 'submittedAt' | 'fixture'
    > {
  documentTypes: DocumentType[]
}
export interface AuditEvent {
  id: string
  at: string
  actor: string
  action: string
  target: string
}
/** Everything in the sample data, and in a browser backup that the backend can import. */
export interface Dataset {
  version: 2
  users: User[]
  programmes: Programme[]
  rubrics: Rubric[]
  activeRubricIds: Record<string, string>
  applications: Application[]
  batches?: UploadBatch[]
  documents: DocumentRecord[]
  audit: AuditEvent[]
  modelAvailable: boolean
}
export interface UploadBatch {
  id: string
  programmeId: string
  intakeYear: string
  filename: string
  uploadedAt: string
  uploadedBy?: string
  source: 'zip' | 'existing'
}
export interface NumberedBatch extends UploadBatch {
  /** Position within the course and intake, oldest first. */
  sequence: number
}
export interface BatchSummary extends NumberedBatch {
  applicantCount: number
  progress: AssessmentProgress
  pendingReviewCount: number
  rejectCount?: number
  conditionalCount?: number
  unconditionalCount?: number
}
export function latestRun<R>(app: { runs: R[] }) {
  return app.runs.at(-1)
}
export function latestDecision<D>(app: { decisions: D[] }) {
  return app.decisions.at(-1)
}
export function currentDecision<D extends DecisionSummary>(app: {
  runs: RunSummary[]
  decisions: D[]
}) {
  const run = latestRun(app)
  const decision = latestDecision(app)
  return run && decision?.runId === run.id ? decision : undefined
}
export function finalDecision(app: ReviewedApplication) {
  const decision = currentDecision(app)
  return decision && isTutorOutcome(decision.outcome) ? decision : undefined
}

/** Where an applicant is between upload and the tutor's decision, in that order. */
export const applicantStatuses = [
  'not started',
  'queued',
  'processing',
  'failed',
  'needs review',
  'unconditional offer',
  'conditional offer',
  'rejected',
] as const
export type ApplicantStatus = (typeof applicantStatuses)[number]

const decidedStatus: Record<TutorOutcome, ApplicantStatus> = {
  Unconditional: 'unconditional offer',
  Conditional: 'conditional offer',
  Reject: 'rejected',
}

/** Offers and rejections are the tutor's decisions, never the AI's recommendation. */
export function applicantStatus(app: ReviewedApplication): ApplicantStatus {
  const run = latestRun(app)
  if (!run) return 'not started'
  if (run.status === 'queued') return 'queued'
  if (run.status === 'running') return 'processing'
  const outcome = finalDecision(app)?.outcome
  if (isTutorOutcome(outcome)) return decidedStatus[outcome]
  return isAssessmentReady(run) ? 'needs review' : 'failed'
}

/** How far the AI has got through a group of applicants. */
export interface AssessmentProgress {
  assessed: number
  queued: number
  processing: number
  failed: number
}

export function assessmentScore(app: ReviewedApplication): number | null {
  const run = latestRun(app)
  return run && isAssessmentReady(run) ? run.overall : null
}
