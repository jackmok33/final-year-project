/** Display copy and accessibility labels for the ModuleCards component. */
export const moduleCardsContent = {
  openProgramme: (name: string) => `Open ${name}`,
  applications: 'Applications',
  offers: 'Offers',
  pending: 'Pending',
  intakeSummary: (total: number, pending: number) =>
    total
      ? `${total} ${total === 1 ? 'applicant' : 'applicants'} · ${pending} pending`
      : 'No applicants yet',
} as const
