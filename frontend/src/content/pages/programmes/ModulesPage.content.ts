/** Display copy and accessibility labels for ModulesPage. */
export const modulesPageContent = {
  title: 'Programme',
  welcome: (name: string) => (name ? `Welcome back, ${name}` : 'Welcome back'),
  welcomeDescription:
    'Review the evidence for each applicant, compare the AI recommendation and record your decision.',
  addCourse: 'Add Programme',
  empty: 'You do not have access to any courses yet. Add a course to get started.',
} as const
