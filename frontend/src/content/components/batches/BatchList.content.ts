/** Display copy and accessibility labels for the BatchList component. */
import { workspaceLabels } from '../../domain/workspace.content'
export const batchListContent = {
  empty: 'No batches yet. Upload a ZIP to add applicants to this intake.',
  pagination: workspaceLabels.pagination,
  batchName: (sequence: number) => `Batch ${sequence}`,
  batch: 'Batch',
  date: 'Date',
  applicants: workspaceLabels.applicants,
  batches: workspaceLabels.batches,
  assessment: 'AI assessment',
  assessed: (done: number, total: number) => `${done} of ${total}`,
  failed: (count: number) => `${count} failed`,
  unconditional: workspaceLabels.unconditional,
  conditional: workspaceLabels.conditional,
  reject: workspaceLabels.reject,
  pendingDecision: workspaceLabels.pendingDecision,
} as const
