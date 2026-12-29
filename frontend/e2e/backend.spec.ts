/** Playwright tests against FastAPI + PostgreSQL: full assessment, English test and service health. */
import {
  resetBackend,
  accountPassword,
  englishTestReport,
  processEnglishTestCheck,
  fullAssessmentDirectory,
  processFullAssessment,
} from './helpers/server'
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { dataset } from './helpers/dataset'
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'

test.beforeEach(async ({ page }) => {
  await resetBackend()
  await page.addInitScript(() => {
    indexedDB.open = () => {
      throw new Error('Browser persistence is disabled in connected tests.')
    }
  })
})

/** Contrast is only meaningful once buttons and dialogs have finished fading in. */
async function finishAnimations(page: Page) {
  await page.locator('body').evaluate((element) =>
    element
      .getAnimations({ subtree: true })
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
      .forEach((animation) => animation.finish()),
  )
}

test('full assessment flow saves four section scores and an overall summary', async ({
  page,
}, info) => {
  test.skip(
    process.env.UCL_FULL_ASSESSMENT_TEST !== 'true',
    'Requires the full-flow test configuration.',
  )
  test.setTimeout(process.env.UCL_FULL_ASSESSMENT_LIVE === 'true' ? 1300000 : 150000)
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('tutor@demo.ucl.local')
  await page.getByLabel('Password', { exact: true }).fill(accountPassword('tutor-a'))
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page.locator('main h1')).toHaveText('Programme')
  await page.goto('/programmes/programme-1/intakes/2026-27/applications/new')
  await page.getByLabel('Candidate reference', { exact: false }).fill('SYNTHETIC-FULL-FLOW')
  for (const [label, kind] of [
    ['Transcript', 'transcript'],
    ['CV', 'cv'],
    ['Personal statement', 'statement'],
    ['Application form', 'application_form'],
    ['English test report', 'english_test'],
    ['References', 'reference'],
  ]) {
    await page
      .getByLabel(`Upload ${label}`, { exact: true })
      .setInputFiles(join(fullAssessmentDirectory, `${kind}.pdf`))
    await expect(
      page.getByRole('button', { name: 'Create application', exact: true }),
    ).toBeEnabled()
  }
  await expect(page.getByText('6 / 100 pages per application', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Create application', exact: true }).click()
  await expect(page).toHaveURL(/\/applications\/[a-f0-9-]{36}$/)
  const queued = page.waitForResponse(
    (response) => response.url().endsWith('/evaluations') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Request evaluation', exact: true }).click()
  expect((await queued).status()).toBe(202)
  await processFullAssessment()
  const saved = await dataset(page)
  const record = saved.applications.find((app) => app.candidate === 'SYNTHETIC-FULL-FLOW')!
  const run = record.runs.at(-1)!
  await writeFile(info.outputPath('assessment-response.json'), JSON.stringify(run, null, 2))
  expect(run.overall).not.toBeNull()
  const rubric = saved.rubrics.find((criteria) => criteria.id === run.rubricId)!
  const weighted = run.sections.reduce(
    (total, section) => total + ((section.score ?? 0) * (rubric.weights[section.key] ?? 0)) / 100,
    0,
  )
  expect(run.overall).toBeCloseTo(weighted, 2)
  const totalText = `Overall score ${run.overall!.toFixed(2)}/100`
  await expect(page.getByText(totalText, { exact: false })).toBeVisible()
  await page.reload()
  await expect(page.getByText(totalText, { exact: false })).toBeVisible()
  await expect(page.getByText('Meets requirement', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('full-assessment-summary.png'), fullPage: true })
  await page.getByRole('tab', { name: 'Score breakdown', exact: true }).click()
  for (const section of [
    'Academic performance',
    'CV & experience',
    'Personal statement',
    'References',
  ]) {
    await expect(page.getByRole('button', { name: new RegExp(section) })).toBeVisible()
  }
  expect(run.sections.map((section) => section.key)).toEqual([
    'academic',
    'cv',
    'statement',
    'references',
  ])
  expect(run.sections.every((section) => typeof section.score === 'number')).toBe(true)
  await page.screenshot({ path: info.outputPath('full-assessment-scores.png'), fullPage: true })
  if (process.env.UCL_FULL_ASSESSMENT_LIVE !== 'true')
    expect(run.sections.map((section) => section.score)).toEqual([66.67, 66.67, 66.67, 66.67])
  expect(run.simulated).toBe(false)
  await page.getByRole('tab', { name: 'Review flag', exact: true }).click()
  await page.getByRole('link', { name: 'View original report, page 1' }).click()
  await expect(page.getByText('Page 1 of 1', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('full-assessment.png'), fullPage: true })

  // Correcting one fact runs only that agent again; every other section keeps its result.
  await page.getByRole('tab', { name: 'Review flag', exact: true }).click()
  await page.getByRole('button', { name: 'Correct a fact', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Correct extracted fact', exact: true })
  await dialog.getByRole('combobox', { name: /^Section/ }).click()
  await page.getByRole('option', { name: 'CV & experience', exact: true }).click()
  await expect(dialog.getByRole('combobox', { name: /^What the AI read/ })).toContainText(
    'Designed and tested',
  )
  const award = 'Won the national data science award in 2025.'
  await dialog.getByLabel('Corrected fact', { exact: false }).fill(award)
  await dialog.getByLabel('Reason for correction', { exact: false }).fill('Shown on the CV.')
  await finishAnimations(page)
  const accessibility = await new AxeBuilder({ page }).analyze()
  expect(
    accessibility.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? '')),
  ).toEqual([])
  await page.screenshot({ path: info.outputPath('correction-form.png') })
  const requeued = page.waitForResponse(
    (response) => response.url().endsWith('/corrections') && response.request().method() === 'POST',
  )
  await dialog.getByRole('button', { name: 'Save & re-evaluate', exact: true }).click()
  expect((await requeued).status()).toBe(202)
  await expect(dialog).toHaveCount(0)
  await processFullAssessment()
  const after = (await dataset(page)).applications
    .find((app) => app.candidate === 'SYNTHETIC-FULL-FLOW')!
    .runs.at(-1)!
  expect(after.parentRunId).toBe(run.id)
  for (const key of ['academic', 'statement', 'references'])
    expect(after.sections.find((section) => section.key === key)).toEqual(
      run.sections.find((section) => section.key === key),
    )
  if (process.env.UCL_FULL_ASSESSMENT_LIVE !== 'true')
    expect(after.sections.find((section) => section.key === 'cv')!.score).toBe(100)
  await expect(page.getByText(`Corrected to: ${award}`, { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Correct a fact', exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('corrected-facts.png'), fullPage: true })
  await page.getByRole('tab', { name: 'AI recommendation', exact: true }).click()
  await expect(
    page.getByText(`Overall score ${after.overall!.toFixed(2)}/100`, { exact: false }),
  ).toBeVisible()
})

test('English test check populates the evidence summary and opens the original report', async ({
  page,
}) => {
  test.setTimeout(150000)
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('tutor@demo.ucl.local')
  await page.getByLabel('Password', { exact: true }).fill(accountPassword('tutor-a'))
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page.locator('main h1')).toHaveText('Programme')
  await page.goto('/programmes/programme-1/intakes/2026-27/applications/new')
  await page.getByLabel('Candidate reference', { exact: false }).fill('SYNTHETIC-IELTS')
  await page
    .getByLabel('Upload English test report', { exact: true })
    .setInputFiles(englishTestReport)
  await page.getByRole('button', { name: 'Create application', exact: true }).click()
  await expect(page).toHaveURL(/\/applications\/[a-f0-9-]{36}$/)
  await page.getByRole('tab', { name: 'Review flag', exact: true }).click()
  const accepted = page.waitForResponse(
    (response) =>
      response.url().endsWith('/english-test-checks') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Run English check', exact: true }).click()
  expect((await accepted).status()).toBe(202)
  await expect(page.getByText('English check queued.', { exact: true })).toBeVisible()
  await processEnglishTestCheck()
  await expect(page.getByText('Meets requirement', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Meets requirement', { exact: true })).toBeVisible()
  await expect(page.getByText('IELTS Academic · 2026-01-15', { exact: true })).toBeVisible()
  const app = (await dataset(page)).applications.find((a) => a.candidate === 'SYNTHETIC-IELTS')!
  expect(app.englishTestCheck?.result).toMatchObject({
    overall: 7,
    listening: 7.5,
    reading: 7,
    writing: 6.5,
    speaking: 7,
  })
  expect(app.runs).toEqual([])
  await page.getByRole('tab', { name: 'AI recommendation', exact: true }).click()
  const recommendation = page.getByRole('tabpanel')
  await expect(recommendation.getByRole('heading', { name: 'Evidence summary' })).toBeVisible()
  await expect(recommendation.getByRole('heading', { name: 'English test' })).toBeVisible()
  await expect(
    recommendation.getByText('IELTS Academic · 2026-01-15', { exact: true }),
  ).toBeVisible()
  await expect(recommendation.getByRole('definition')).toHaveText([
    '7.0',
    '7.5',
    '7.0',
    '6.5',
    '7.0',
  ])
  await expect(recommendation.getByText('Meets requirement', { exact: true })).toBeVisible()
  await expect(
    recommendation.getByRole('heading', { name: 'Why this recommendation' }),
  ).toHaveCount(0)
  await page.reload()
  await expect(recommendation.getByRole('definition')).toHaveText([
    '7.0',
    '7.5',
    '7.0',
    '6.5',
    '7.0',
  ])
  await page.getByRole('tab', { name: 'Review flag', exact: true }).click()
  await page.getByRole('link', { name: 'View original report, page 1' }).click()
  await expect(page.getByRole('combobox', { name: 'Original document', exact: true })).toHaveText(
    'synthetic-ielts.pdf',
  )
  await expect(page.getByText('Page 1 of 1', { exact: true })).toBeVisible()
})

test('administrator service health checks the API and recovers after a connection failure', async ({
  page,
}, info) => {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('admin@demo.ucl.local')
  await page.getByLabel('Password', { exact: true }).fill(accountPassword('admin-a'))
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page.locator('main h1')).toHaveText('Users')

  const healthUrl = 'http://127.0.0.1:5174/api/v1/health'
  const responsePromise = page.waitForResponse(
    (response) => response.url() === healthUrl && response.request().method() === 'GET',
  )
  await page.getByRole('link', { name: 'Service health', exact: true }).click()
  const response = await responsePromise
  expect(response.status()).toBe(200)
  expect(await response.json()).toMatchObject({ status: 'ok', mode: 'mock' })
  await expect(page.locator('main h1')).toHaveText('Service health')
  await expect(page.getByText('Available', { exact: true })).toBeVisible()
  await expect(page.getByText('Mock', { exact: true })).toBeVisible()
  await expect(page.getByText('Database connection', { exact: true })).toBeVisible()
  await expect(page.getByText('AI inference', { exact: true })).toBeVisible()
  await expect(page.getByText('Not configured', { exact: true })).toHaveCount(2)
  await expect(page.getByText(/^Last checked:/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Refresh status', exact: true })).toBeEnabled()
  await page.evaluate(() => document.fonts.ready)
  await finishAnimations(page)
  const accessibility = await new AxeBuilder({ page }).analyze()
  expect(
    accessibility.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? '')),
  ).toEqual([])
  await page.screenshot({ path: info.outputPath('admin-health-connected.png'), fullPage: true })

  await page.route(healthUrl, (route) => route.abort())
  await page.getByRole('button', { name: 'Refresh status', exact: true }).click()
  await expect(page.getByText('Unavailable', { exact: true })).toBeVisible()
  await expect(page.getByText('Available', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('alert')).toBeVisible()

  await page.unroute(healthUrl)
  const recovery = page.waitForResponse(healthUrl)
  await page.getByRole('button', { name: 'Refresh status', exact: true }).click()
  expect((await recovery).status()).toBe(200)
  await expect(page.getByText('Available', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)

  await page.goto('/applications/APP-2026-0142')
  await expect(page).toHaveURL('/admin/users')
  await expect(page.locator('main h1')).toHaveText('Users')
  await expect(page.getByRole('region', { name: 'Application review' })).toHaveCount(0)
})
