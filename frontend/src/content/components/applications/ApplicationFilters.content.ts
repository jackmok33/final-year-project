/** Display copy and accessibility labels for the ApplicationFilters component. */
import { domainLabelsContent } from '../../domain/types.content'
import { applicationTableContent } from './ApplicationTable.content'
export const applicationFiltersContent = {
  readinessLabels: domainLabelsContent.readinessLabels,
  statusLabels: domainLabelsContent.applicantStatusLabels,
  documentFilter: (label: string) => `${applicationTableContent.documents}: ${label}`,
  search: 'Search applicant',
  allStatus: 'All status',
  sort: 'Sort by',
  newest: 'Newest first',
  highest: 'Highest score',
  lowest: 'Lowest score',
  nameSort: 'Name',
  sortColumns: {
    id: applicationTableContent.id,
    name: applicationTableContent.name,
    studentId: applicationTableContent.studentId,
    documents: applicationTableContent.documents,
    university: applicationTableContent.university,
    score: applicationTableContent.score,
    recommendation: applicationTableContent.ai,
    status: applicationTableContent.status,
    submittedAt: 'Submission date',
  },
  columnSort: (column: string, direction: 'asc' | 'desc') =>
    `${column} (${direction === 'asc' ? 'ascending' : 'descending'})`,
  addApplicant: 'Add applicant',
} as const
