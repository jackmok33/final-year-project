/** Reads everything the signed-in account may see, straight from the test server. */
import type { Page } from '@playwright/test'
import type {
  Application,
  Dataset,
  Programme,
  Rubric,
  UploadBatch,
  User,
} from '../../src/domain/types'
import type { ApplicationDetail } from '../../src/services/contracts'

export async function dataset(
  page: Page,
): Promise<Omit<Dataset, 'version' | 'audit' | 'modelAvailable'>> {
  return page.evaluate(async () => {
    async function get<T>(path: string): Promise<T> {
      const response = await fetch('/api/v1' + path)
      if (!response.ok) throw new Error(`The test server refused ${path}.`)
      return response.json()
    }
    const me = await get<User>('/me')
    const users = me.roles.includes('admin') ? await get<User[]>('/accounts') : [me]
    const programmes = me.roles.includes('tutor') ? await get<Programme[]>('/programmes') : []
    const courses = await Promise.all(
      programmes.map(async ({ id }) => {
        const [criteria, batches, rows] = await Promise.all([
          get<{ rubrics: Rubric[]; activeId: string }>(`/programmes/${id}/criteria`),
          get<UploadBatch[]>(`/programmes/${id}/batches`),
          get<Application[]>(`/programmes/${id}/applications`),
        ])
        const details = await Promise.all(
          rows.map((row) => get<ApplicationDetail>(`/applications/${row.id}`)),
        )
        return { id, criteria, batches, details }
      }),
    )
    return {
      users,
      programmes,
      rubrics: courses.flatMap((course) => course.criteria.rubrics),
      activeRubricIds: Object.fromEntries(courses.map((c) => [c.id, c.criteria.activeId])),
      batches: courses.flatMap((course) => course.batches),
      applications: courses.flatMap((c) => c.details.map((detail) => detail.application)),
      documents: courses.flatMap((c) => c.details.flatMap((detail) => detail.documents)),
    }
  })
}
