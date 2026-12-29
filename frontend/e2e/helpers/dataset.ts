/** Loads the synthetic browser-test dataset fixture. */
import type { Page } from '@playwright/test'
import type { Dataset } from '../../src/domain/types'

export async function dataset(page: Page): Promise<Dataset> {
  return page.evaluate(async () => {
    const response = await fetch('/api/v1/workspace')
    if (!response.ok) throw new Error('Server test dataset is unavailable.')
    return response.json()
  })
}
