/** Display copy and accessibility labels for the analytics tab and its charts. */
import { workspaceLabels } from '../../domain/workspace.content'
import { batchListContent } from './BatchList.content'

const applicantCount = (count: number) => `${count} ${count === 1 ? 'applicant' : 'applicants'}`

export const courseAnalyticsContent = {
  outcomes: {
    unconditional: workspaceLabels.unconditional,
    conditional: workspaceLabels.conditional,
    reject: workspaceLabels.reject,
    pending: workspaceLabels.pendingDecision,
  },
  analyticsTitle: 'Decision overview',
  analyticsDescription: 'Tutor decisions for the current assessment in this intake.',
  donutLabel: 'Tutor decisions by outcome',
  applicants: 'Applicants',
  applicantCount,
  share: (value: number) => `${Math.round(value * 100)}%`,
  batchTitle: 'Decisions by batch',
  batchDescription: (shown: number, total: number) =>
    shown < total
      ? `Applicants in the newest ${shown} of ${total} upload batches, split by tutor decision.`
      : 'Applicants in each upload batch, split by tutor decision.',
  batchName: batchListContent.batchName,
  noBatches: 'No upload batches in this intake yet.',
  scoreTitle: 'Overall score distribution',
  scoreDescription: (missing: number) =>
    missing
      ? `Applicants in each score band. ${applicantCount(missing)} without a score not shown.`
      : 'Applicants in each score band.',
  scoreBand: (from: number, to: number) =>
    from === 0 ? `Under ${to}` : to === 100 ? `${from}–100` : `${from}–${to - 1}`,
  noScores: 'No assessment scores in this intake yet.',
  noData: 'No applications in this intake yet.',
} as const
