/** Playwright tests for the scripted sample assessments used when no AI model is connected. */
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { dataset } from './helpers/dataset'
import { accountPassword, resetBackend } from './helpers/server'

test.beforeEach(resetBackend)

async function reEvaluate(page: Page) {
  await page.getByRole('button', { name: 'Re-run AI evaluation', exact: true }).click()
}

for (const viewport of [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test(`FastAPI mock assessment, persistence and disconnection on ${viewport.name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto('/login')
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill('tutor@demo.ucl.local')
    await page.getByLabel('Password', { exact: true }).fill(accountPassword('tutor-a'))
    await page.getByRole('button', { name: 'Sign In', exact: true }).click()
    await expect(page.locator('main h1')).toHaveText('Programme')
    await page.goto('/applications/APP-2026-0143')
    await expect(
      page.getByRole('heading', { name: '2 - Ashy Handgun - 39485584', exact: true, level: 1 }),
    ).toBeVisible()
    await expect(page).toHaveURL(
      /\/programmes\/programme-1\/intakes\/2026-27\/batches\/[^/?]+\/applications\/APP-2026-0143$/,
    )
    const breadcrumbs = page.getByRole('navigation', { name: 'Breadcrumb', exact: true })
    await expect(breadcrumbs.getByRole('link')).toHaveText([
      'Programme',
      'CSML 26/27',
      'Batch 1',
      '2 - Ashy Handgun - 39485584',
    ])
    await expect(breadcrumbs.getByRole('link').last()).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveCount(0)
    await expect(page.getByText(/FastAPI connected/)).toHaveCount(0)
    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/applications/APP-2026-0143/evaluations') &&
        response.request().method() === 'POST',
    )
    await reEvaluate(page)
    const response = await responsePromise
    expect(response.status()).toBe(200)
    const run = (await dataset(page)).applications
      .find((a) => a.id === 'APP-2026-0143')!
      .runs.at(-1)!
    expect(run.overall).toBe(88.5)
    expect(run.recommendation).toBe('Offer')
    expect(run.evaluationSource).toBe('fastapi-mock')
    await expect(
      page
        .getByRole('region', { name: 'Application review' })
        .getByText('Unconditional', { exact: true }),
    ).toBeVisible()
    await expect(page.getByText(/FastAPI mock assessment: Offer/)).toBeVisible()
    await page.reload()
    await expect(page.getByText(/FastAPI mock assessment: Offer/)).toBeVisible()
    const results = await new AxeBuilder({ page }).analyze()
    expect(
      results.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? '')),
    ).toEqual([])

    // Results keep their evidence data while original PDFs are opened from View documents.
    await expect(page.getByRole('tabpanel').getByRole('link')).toHaveCount(0)
    await page.getByRole('tab', { name: 'Score breakdown', exact: true }).click()
    await expect(page.getByRole('tabpanel').getByRole('link')).toHaveCount(0)
    await page.getByRole('tab', { name: 'View documents', exact: true }).click()
    await expect(page.getByRole('combobox', { name: 'Original document', exact: true })).toHaveText(
      'Transcript.pdf',
    )
    await expect(page.getByText('Page 2 of 4', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Download original', exact: true })).toBeVisible()
    await page.getByRole('tab', { name: 'AI recommendation', exact: true }).click()
    await page.route('**/api/v1/applications/APP-2026-0143/evaluations', (route) => route.abort())
    await reEvaluate(page)
    await expect(page.getByText(/Cannot reach the application backend/)).toBeVisible()
    await expect(page.getByText(/FastAPI mock assessment: Offer/)).toBeVisible()
    await page.reload()
    await expect(page.getByText(/FastAPI mock assessment: Offer/)).toBeVisible()
    await page.unroute('**/api/v1/applications/APP-2026-0143/evaluations')
    await page.goto('/criteria')
    await page.getByRole('button', { name: 'Recommendation thresholds' }).click()
    await page.getByLabel('Offer from', { exact: true }).fill('95')
    const previousCriteriaId = (await dataset(page)).activeRubricIds['programme-1']
    await page.getByRole('button', { name: 'Save criteria', exact: true }).click()
    await expect
      .poll(async () => (await dataset(page)).activeRubricIds['programme-1'])
      .not.toBe(previousCriteriaId)
    await page.goto('/applications/APP-2026-0143')
    const nextResponse = page.waitForResponse((response) =>
      response.url().endsWith('/api/v1/applications/APP-2026-0143/evaluations'),
    )
    await reEvaluate(page)
    const updatedResponse = await nextResponse
    expect(updatedResponse.status()).toBe(200)
    const stored = await dataset(page)
    const updated = stored.applications.find((a) => a.id === 'APP-2026-0143')!.runs.at(-1)!
    const criteria = stored.rubrics.find((r) => r.id === stored.activeRubricIds['programme-1'])!
    expect(criteria).toMatchObject({ version: '1.1', offerFrom: 95 })
    expect(updated.rubricId).toBe(criteria.id)
    expect(updated.recommendation).toBe('Further review')
    await expect(
      page
        .getByRole('region', { name: 'Application review' })
        .getByText('Conditional', { exact: true }),
    ).toBeVisible()
    await expect(page.getByText(/FastAPI mock assessment: Further review/)).toBeVisible()
  })
}
