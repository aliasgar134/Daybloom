import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const nav = (p: Page, name: string) =>
  p.getByRole('navigation').getByRole('link', { name, exact: true }).click()
const saved = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('daybloom.v1.journal') || '{}'))
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e
  })
  await page.clock.setFixedTime(new Date('2026-12-31T15:00:00Z'))
})

async function android(page: Page, options: { health?: boolean; denied?: boolean } = {}) {
  await page.addInitScript(({ health = true, denied = false }) => {
    let permission = false
    let notifications = false
    const dispatch = (name: string, detail: unknown) =>
      window.dispatchEvent(new CustomEvent('bloom-' + name, { detail }))
    const android = window as any
    android.healthReads = 0
    android.Daybloom = {
      access: () => permission,
      settings: () => {
        permission = true
        dispatch('resume', true)
      },
      queryUsage: () => {
        if (!permission) throw Error('Read attempted before access')
        dispatch('usage', {
          usage: {
            '2026-12-31': {
              minutes: 57,
              apps: [{ pkg: 'example.notes', name: 'Notepad', minutes: 57 }],
              hourly: [...Array(9).fill(0), 57, ...Array(14).fill(0)],
              source: 'device',
              pickups: 12,
            },
            '2026-12-30': { minutes: -1, apps: [], source: 'device' },
          },
        })
      },
      icon: () => '',
      notifications: () => notifications,
      requestNotifications: () => {
        notifications = true
        dispatch('permission', true)
      },
      schedule: (json: string) => {
        android.alarms = JSON.parse(json)
      },
      saveFile: () => {},
      healthSupported: () => health,
      healthSettings: () => {
        android.openedHealth = true
      },
      importHealth: (date: string) => {
        android.healthReads++
        if (denied) {
          dispatch('health', { error: 'permission' })
          return
        }
        dispatch('health', { date, steps: 7923, sleep: 457, water: 1350 })
      },
    }
  }, options)
  await page.goto('/')
  await expect(page.getByRole('dialog', { name: 'Welcome to Daybloom' })).toBeVisible()
  await page.getByPlaceholder('First name (optional)').fill('Sam')
  await button(page, 'Start my journal').click()
  await expect(page.getByRole('dialog', { name: 'Phone tracking' })).toBeVisible()
}
test('Android bridge · user initiates usage and health reads, controls what is saved', async ({ page }) => {
  await android(page)
  expect((await saved(page)).usage).toEqual({})
  await button(page, 'Open Usage Access').click()
  await expect(page.locator('.usage-summary')).toContainText('57m')
  await expect(page.locator('.top-apps')).toContainText('Notepad')
  expect((await saved(page)).usage['2026-12-30']).toBeUndefined()
  expect(await page.evaluate(() => (window as any).healthReads)).toBe(0)
  await button(page, 'Check in').click()
  await page.getByText('Import from Health Connect', { exact: true }).click()
  await button(page, 'Read totals').click()
  await expect(page.locator('.reading-options')).toContainText('7h 37m')
  expect(await page.evaluate(() => (window as any).healthReads)).toBe(1)
  await page.getByRole('checkbox', { name: /Hydration/ }).uncheck()
  await button(page, 'Fill check-in').click()
  await expect(page.getByLabel('Hours slept')).toHaveValue('7')
  await expect(page.getByLabel('Minutes slept')).toHaveValue('37')
  await expect(page.getByLabel('Water in milliliters')).toHaveValue('')
  expect((await saved(page)).health).toEqual({})
  await page.getByLabel('Minutes slept').fill('25')
  await button(page, 'Save check-in').click()
  await expect.poll(async () => (await saved(page)).health['2026-12-31']).toEqual({ sleep: 445, steps: 7923 })
  await page.reload()
  await expect(page.locator('.health-card')).toContainText('7h 25m')
  await expect(page.locator('.usage-summary')).toContainText('57m')
})
test('Android bridge · declining health access leaves manual input intact', async ({ page }) => {
  await android(page, { denied: true })
  await button(page, 'Use manual entry for now').click()
  await button(page, 'Check in').click()
  await page.getByPlaceholder('Step count').fill('6543')
  await page.getByText('Import from Health Connect', { exact: true }).click()
  await button(page, 'Read totals').click()
  await expect(page.getByText(/No permission granted/)).toBeVisible()
  await button(page, 'Manage access').click()
  expect(await page.evaluate(() => (window as any).openedHealth)).toBe(true)
  await button(page, 'Save check-in').click()
  await expect.poll(async () => (await saved(page)).health['2026-12-31']).toEqual({ steps: 6543 })
})
test('Android bridge · unsupported health API and scheduled task notifications', async ({ page }) => {
  await android(page, { health: false })
  await button(page, 'Use manual entry for now').click()
  await button(page, 'Check in').click()
  await expect(page.locator('.health-import')).toHaveCount(0)
  await button(page, 'Close').click()
  await button(page, 'Profile and settings').click()
  await button(page, 'Profile & settings').click()
  await page.getByRole('checkbox', { name: /Task and timer reminders/ }).check()
  await button(page, 'Close').click()
  await button(page, 'Add task').click()
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Task name').fill('Afternoon reading')
  await modal.getByLabel('Time').fill('16:15')
  await modal.getByRole('button', { name: 'Add task', exact: true }).click()
  await expect
    .poll(() => page.evaluate(() => (window as any).alarms.tasks))
    .toEqual([{ title: 'Afternoon reading', at: new Date('2026-12-31T21:15:00Z').valueOf() }])
  await page.getByRole('checkbox', { name: 'Afternoon reading' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).alarms.tasks)).toEqual([])
})
test.describe('Installed web app', () => {
  test.use({ serviceWorkers: 'allow' })
  test('cached bundle works without a connection', async ({ page, context }) => {
    await page.goto('/')
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
    await context.setOffline(true)
    await page.reload()
    await expect(page.locator('.usage-summary')).toContainText('2h 34m')
    await expect
      .poll(() =>
        page.evaluate(() => [...document.images].every((image) => image.complete && image.naturalWidth > 0)),
      )
      .toBe(true)
    await nav(page, 'Bloom AI')
    await page.getByLabel('Ask Bloom', { exact: true }).fill('How much time did I spend on my phone?')
    await button(page, 'Send message').click()
    await expect(page.getByText(/You logged 2h 34m today/)).toBeVisible()
    await page.getByLabel('Ask Bloom', { exact: true }).fill('How much vitamin C is in 100 g of papaya?')
    await button(page, 'Send message').click()
    await expect(page.getByText(/Papayas, raw · 100 g.*60.9 mg/)).toBeVisible()
    await nav(page, 'Today')
    await page.getByRole('button', { name: /Food diary/ }).click()
    await button(page, 'Add to Lunch').click()
    await page.getByLabel('Search foods').fill('papaya')
    await expect(page.locator('.food-hit').first()).toContainText(/papaya/i)
  })
})
test('accessibility · all pages and the main sheets', async ({ page }) => {
  test.setTimeout(120000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  async function check(title: string) {
    await page.evaluate(() => document.fonts.ready)
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
      .analyze()
    const issues = result.violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)])
    expect(issues, title).toEqual([])
  }
  for (const title of ['Screen time', 'Tasks', 'Health', 'Bloom AI', 'Today']) {
    await nav(page, title)
    await check(title)
  }
  for (const title of ['Check in', 'Add task', 'Start focus', 'Start my journal']) {
    await button(page, title).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await check(title)
    await button(page, 'Close').click()
  }
})
