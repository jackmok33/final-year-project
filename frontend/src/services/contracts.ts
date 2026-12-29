/** Transport-neutral request types and read models shared by the service adapters. */
import type {
  Application,
  ApplicationListItem,
  BatchSummary,
  DocumentRecord,
  DocumentType,
  NumberedBatch,
  Programme,
  Rubric,
  SectionKey,
  TutorOutcome,
  User,
} from '../domain/types'

/** Who the session cookie belongs to, without any applicant data. */
export type SignedInAccount = Pick<User, 'id' | 'roles'> & { mustChangePassword: boolean }

export interface ApplicationDetail {
  application: Application
  documents: DocumentRecord[]
  rubrics: Rubric[]
}

export interface ProgrammeIntake {
  programmeId: string
  years: string[]
}

export interface RubricCollection {
  rubrics: Rubric[]
  activeId?: string
}

export interface ServiceStatus {
  model: 'available' | 'unavailable' | 'not configured'
  worker: 'working' | 'idle' | 'waiting for model' | 'not responding'
  queue: { waiting: number; running: number; oldestWaitingSince: string | null }
}

export type Query =
  | { op: 'me' | 'programmes' | 'users' | 'programmeIntakes' | 'serviceStatus' }
  | { op: 'applications' | 'rubrics'; programmeId: string }
  | { op: 'application'; id: string }
  | { op: 'batches'; programmeId: string; intakeYear: string }
  | { op: 'batch'; id: string }

export interface QueryResults {
  me: User
  programmes: Programme[]
  users: User[]
  programmeIntakes: ProgrammeIntake[]
  applications: ApplicationListItem[]
  rubrics: RubricCollection
  application: ApplicationDetail
  batches: BatchSummary[]
  batch: NumberedBatch
  serviceStatus: ServiceStatus
}

export type QueryResult<Q extends Query = Query> = QueryResults[Q['op']]

export interface UploadReference {
  id: string
  type: DocumentType
}

// Adapter commands are not a REST endpoint specification.
export type Command =
  | { op: 'importBatch'; programmeId: string; intakeYear: string; archiveId: string }
  | {
      op: 'create'
      candidate: string
      programmeId: string
      intakeYear?: string
      batchId?: string
      uploads: UploadReference[]
    }
  | { op: 'evaluate'; id: string }
  | { op: 'checkEnglishTest'; id: string }
  | {
      op: 'correct'
      id: string
      runId: string
      section: SectionKey
      original: string | null
      value: string
      reason: string
      documentId: string
      page: number
    }
  | {
      op: 'decide'
      id: string
      runId: string
      outcome: TutorOutcome
      reason: string
    }
  | { op: 'rubric'; rubric: Rubric }
  | { op: 'user'; user: User }
  | { op: 'approveUser' | 'rejectUser' | 'issuePassword'; id: string }
  | { op: 'workspace'; name: string }
  | { op: 'deleteApplicant'; id: string; confirmed: boolean }

export interface CommandResult {
  id?: string
  batchId?: string
  /** Shown once to the administrator who issued it. */
  temporaryPassword?: string
}
