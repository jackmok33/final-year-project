/** Display copy and accessibility labels for the AccessRequestsTable component. */
export const accessRequestsTableContent = {
  title: (count: number) => `Account requests (${count})`,
  tableLabel: 'Account requests',
  person: 'Person',
  requested: 'Requested',
  actions: 'Actions',
  approve: 'Approve',
  reject: 'Reject',
  approveLabel: (name: string) => `Approve ${name}`,
  rejectLabel: (name: string) => `Reject ${name}`,
  date: (value: string) => new Date(value).toLocaleDateString('en-GB', { dateStyle: 'medium' }),
  checkIdentity:
    'Email addresses are not verified. Check that you know the person before approving. New accounts start as admissions tutors.',
} as const
