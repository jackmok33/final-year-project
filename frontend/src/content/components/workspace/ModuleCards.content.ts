/** Display copy and accessibility labels for the ModuleCards component. */
export const moduleCardsContent = {
  openProgramme: (name: string) => `Open ${name}`,
  intake: 'Intake',
  applications: 'Applications',
  offers: 'Offers',
  pending: 'Pending',
  notAvailable: '—',
  intakeSummary: (total: number, offers: number, pending: number) =>
    `Applications ${total}, offers ${offers}, pending ${pending}`,
} as const
