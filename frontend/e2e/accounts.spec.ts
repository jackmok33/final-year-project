/** Playwright tests for sign-in, account requests, temporary passwords and administrator control. */
import { resetBackend, accountPassword } from './helpers/server'
import { test, expect, type Browser, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const PASSWORD = 'Mango!42x'
const tutor = 'tutor@demo.ucl.local'

test.beforeEach(resetBackend)

async function submit(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
}
async function signIn(page: Page, email: string, password: string, heading: string) {
  await submit(page, email, password)
  await expect(page.locator('main h1')).toHaveText(heading)
}
/** Each person has their own browser, so their cookies stay apart. */
async function person(browser: Browser) {
  return (await browser.newContext()).newPage()
}
async function administrator(browser: Browser) {
  const page = await person(browser)
  await signIn(page, 'admin@demo.ucl.local', accountPassword('admin-a'), 'Users')
  return page
}
async function accessible(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  await page.locator('body').evaluate((element) =>
    element
      .getAnimations({ subtree: true })
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
      .forEach((animation) => animation.finish()),
  )
  const results = await new AxeBuilder({ page }).analyze()
  expect(
    results.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? '')),
  ).toEqual([])
}

test('a requested account waits for approval, works, and stops when deactivated', async ({
  page,
  browser,
}, info) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Request an account' }).click()
  await expect(page).toHaveURL('/register')
  await page.getByLabel('Full name').fill('New Tutor')
  await page.getByLabel('Work email').fill('new.tutor@example.test')
  await page.getByLabel('Password', { exact: true }).fill('too short')
  await page.getByLabel('Confirm password').fill('too short')
  await page.getByRole('button', { name: 'Send request' }).click()
  await expect(page.getByRole('alert')).toContainText(
    'at least 8 characters, including a letter, a number and a special character',
  )
  await accessible(page)
  await page.screenshot({ path: info.outputPath('register.png') })
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Send request' }).click()
  await expect(page.getByRole('heading', { name: 'Request received' })).toBeVisible()
  await submit(page, 'new.tutor@example.test', PASSWORD)
  await expect(page.getByRole('alert')).toContainText("waiting for an administrator's approval")

  const admin = await administrator(browser)
  await expect(admin.getByText('Account requests (1)')).toBeVisible()
  await accessible(admin)
  await admin.screenshot({ path: info.outputPath('admin-requests.png'), fullPage: true })
  await admin.getByRole('button', { name: 'Approve New Tutor' }).click()
  await expect(admin.getByText('New Tutor can now sign in.')).toBeVisible()
  await expect(admin.getByRole('table', { name: 'Account requests' })).toHaveCount(0)

  await signIn(page, 'new.tutor@example.test', PASSWORD, 'Programme')
  await admin.getByRole('button', { name: 'Deactivate New Tutor' }).click()
  await admin.getByRole('button', { name: 'Confirm' }).click()
  await expect(admin.getByRole('row', { name: /New Tutor/ })).toContainText('Inactive')
  // The open screen notices within one check of the account.
  await expect(page.getByText('Your session has ended. Sign in again.')).toBeVisible()
  await submit(page, 'new.tutor@example.test', PASSWORD)
  await expect(page.getByRole('alert')).toContainText('has been deactivated')
})

test('a temporary password must be replaced before any records open', async ({
  page,
  browser,
}, info) => {
  const admin = await administrator(browser)
  await admin.getByRole('button', { name: 'Edit Jack' }).click()
  await admin.getByRole('button', { name: 'Issue temporary password' }).click()
  await admin.getByRole('button', { name: 'Confirm' }).click()
  const temporary = await admin.getByRole('textbox', { name: 'Temporary password' }).inputValue()
  await accessible(admin)
  await admin.getByRole('button', { name: 'Done' }).click()

  await submit(page, tutor, accountPassword('tutor-a'))
  await expect(page.getByRole('alert')).toContainText('The email or password is incorrect.')
  await submit(page, tutor, temporary)
  await expect(page).toHaveURL('/set-password')
  await page.goto('/programmes')
  await expect(page).toHaveURL('/set-password')
  await page.getByLabel(/Current password/).fill(temporary)
  await page.getByLabel(/^New password/).fill(PASSWORD)
  await page.getByLabel(/Confirm new password/).fill(PASSWORD)
  await accessible(page)
  await page.screenshot({ path: info.outputPath('set-password.png') })
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.locator('main h1')).toHaveText('Programme')
})

test('the session survives a reload and a new tab, is unreadable to scripts, and ends at logout', async ({
  page,
  context,
}) => {
  await signIn(page, tutor, accountPassword('tutor-a'), 'Programme')
  await page.reload()
  await expect(page.locator('main h1')).toHaveText('Programme')
  const [cookie] = await context.cookies()
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict' })
  const visible = await page.evaluate(() =>
    JSON.stringify([document.cookie, { ...sessionStorage }, { ...localStorage }]),
  )
  expect(visible).not.toContain(cookie.value)
  const second = await context.newPage()
  await second.goto('/programmes')
  await expect(second.locator('main h1')).toHaveText('Programme')
  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('menuitem', { name: 'Logout' }).click()
  await expect(page).toHaveURL('/login')
  await expect(second.getByText('Your session has ended. Sign in again.')).toBeVisible()
  await context.addCookies([cookie])
  await page.goto('/programmes')
  await expect(page).toHaveURL('/login')
})

test('changing a password signs out other devices and repeated guesses are paused', async ({
  page,
  browser,
}) => {
  const other = await person(browser)
  await signIn(other, tutor, accountPassword('tutor-a'), 'Programme')
  await signIn(page, tutor, accountPassword('tutor-a'), 'Programme')
  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('menuitem', { name: 'Change password' }).click()
  await page.getByLabel(/Current password/).fill(accountPassword('tutor-a'))
  await page.getByLabel(/^New password/).fill(PASSWORD)
  await page.getByLabel(/Confirm new password/).fill(PASSWORD)
  await page.getByRole('button', { name: 'Change password', exact: true }).click()
  await expect(page.getByText(/^Password changed\./)).toBeVisible()
  await expect(other.getByText('Your session has ended. Sign in again.')).toBeVisible()
  await other.goto('/login')
  await other.getByRole('textbox', { name: 'Email', exact: true }).fill(tutor)
  await other.getByLabel('Password', { exact: true }).fill('a wrong password')
  for (let attempt = 0; attempt < 5; attempt++) {
    await other.getByRole('button', { name: 'Sign In', exact: true }).click()
    await expect(other.getByRole('alert')).toContainText('incorrect')
  }
  await other.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(other.getByRole('alert')).toContainText('Too many attempts.')
})
