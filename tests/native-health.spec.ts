import { test, expect, type Page } from '@playwright/test'
import { emptyData } from '../src/lib/model.ts'

const today = '2027-01-02'
const journal = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('daybloom.v1.journal') || '{}'))

async function open(page: Page, native: boolean) {
  await page.clock.setFixedTime(new Date('2027-01-02T17:30:00Z'))
  const seed = emptyData()
  seed.health[today] = { steps: 508, mood: 4 }
  await page.addInitScript(
    ({ seed, native }) => {
      if (!localStorage.getItem('daybloom.v1.journal'))
        localStorage.setItem('daybloom.v1.journal', JSON.stringify(seed))
      localStorage.setItem('daybloom.v1.mode', 'journal')
      if (!native) return
      let grants: string[] = []
      let ticket = ''
      const healthPermissions = () => JSON.stringify(grants)
      const send = (payload: unknown) =>
        window.dispatchEvent(new CustomEvent('bloom-healthReview', { detail: payload }))
      Object.defineProperty(window, 'Daybloom', {
        value: {
          access: () => false,
          notifications: () => false,
          schedule: () => {},
          healthSupported: () => true,
          healthPermissions,
          healthSettings: () => {},
          icon: () => '',
          limitWatch: () => {},
          importHealthFor: (_date: string, id: string) => {
            ticket = id
          },
        },
      })
      window.addEventListener('fixture-grants', (e) => {
        if (e instanceof CustomEvent) grants = e.detail
        window.dispatchEvent(new Event('bloom-resume'))
      })
      window.addEventListener('fixture-reading', (e) => {
        if (e instanceof CustomEvent) send({ requestId: ticket, ...e.detail })
      })
    },
    { seed, native },
  )
  await page.goto('/#wearables')
  await expect(page.getByRole('heading', { name: 'Devices', exact: true })).toBeVisible()
}
async function fixture(page: Page, event: string, detail: unknown) {
  await page.evaluate(
    ({ event, detail }) => {
      window.dispatchEvent(new CustomEvent('fixture-' + event, { detail }))
    },
    { event, detail },
  )
}

test('Devices · a permission does not prove a connected watch and revoked or stale replies cannot be saved', async ({
  page,
}) => {
  await open(page, true)
  await expect(page.getByText('No permissions granted', { exact: true })).toBeVisible()
  await fixture(page, 'grants', ['STEPS', 'HEART_RATE'])
  await expect(page.getByText('2 of 11 permissions granted', { exact: true })).toBeVisible()
  const read = page.getByRole('button', { name: 'Read Health Connect' })
  const save = page.getByRole('button', { name: /Add .* to journal/ })
  const data = {
    date: today,
    steps: 1000,
    heartRate: 72,
    sleep: 490,
    grantedMetrics: ['STEPS', 'HEART_RATE'],
    evidence: {
      HEART_RATE: {
        origin: 'example.watch',
        at: '2027-01-02T15:04:00Z',
        startOffset: '-05:00',
        samples: 5,
        unit: 'bpm',
      },
    },
  }
  await fixture(page, 'reading', data)
  await expect(save).toHaveCount(0)
  await read.click()
  await fixture(page, 'reading', { ...data, requestId: 'stale' })
  await fixture(page, 'reading', { ...data, date: '2026-12-30' })
  await expect(save).toHaveCount(0)
  await fixture(page, 'reading', data)
  await expect(save).toBeVisible()
  await expect(page.getByText(/example.watch/).first()).toBeVisible()
  expect((await journal(page)).life.wearables.records).toHaveLength(0)
  await fixture(page, 'grants', [])
  await expect(save).toHaveCount(0)
  await fixture(page, 'grants', ['STEPS', 'HEART_RATE'])
  await read.click()
  await fixture(page, 'reading', data)
  await save.click()
  await expect.poll(async () => (await journal(page)).life.wearables.records.length).toBe(2)
  const saved = await journal(page)
  expect(saved.health[today]).toEqual({ steps: 508, mood: 4 })
  expect(saved.life.wearables.connections.map((c: { kind: string }) => c.kind)).toEqual(['health-connect'])
  expect(saved.life.wearables.records.map((r: { metric: string }) => r.metric).sort()).toEqual([
    'heart-rate',
    'steps',
  ])
  await page.reload()
  // The history starts on Steps. Review the actual heart-rate source after a cold load.
  await page.getByRole('combobox', { name: 'Measurement' }).selectOption('heart-rate')
  await expect(page.getByText('72 bpm', { exact: true })).toBeVisible()
  await expect(page.getByText('No permissions granted', { exact: true })).toBeVisible()
  await expect(page.getByText(/example.watch/).first()).toBeVisible()
})

test('Devices · CSV review works offline, repeat import is idempotent and undo survives a second import attempt', async ({
  page,
}) => {
  await open(page, false)
  await expect(page.getByRole('button', { name: 'Read Health Connect' })).toHaveCount(0)
  const input = page.locator('input[type=file][accept*="csv"]')
  const upload = () =>
    input.setInputFiles({
      name: 'watch.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('date,steps,distance (m)\n2027-01-02,48,100\n'),
    })
  await upload()
  await expect(page.getByText('100 m', { exact: true }).first()).toBeVisible()
  const add = page.getByRole('button', { name: /Add .* to journal/ })
  await add.click()
  await expect.poll(async () => (await journal(page)).life.wearables.records.length).toBe(2)
  await upload()
  await expect(page.getByText(/already recorded/).first()).toBeVisible()
  await expect(add).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo import' }).click()
  await expect.poll(async () => (await journal(page)).life.wearables.records.length).toBe(0)
  expect((await journal(page)).health[today].steps).toBe(508)
})

test('Devices · choose individual values, remove one, undo and preserve other check-ins', async ({
  page,
}) => {
  await open(page, false)
  await page.locator('input[type=file][accept*="csv"]').setInputFiles({
    name: 'readings.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('date,steps,distance (m)\n2027-01-02,48,100\n'),
  })
  await page.getByRole('checkbox', { name: /Include Steps/ }).uncheck()
  await page.getByRole('button', { name: 'Add 1 to journal' }).click()
  await expect.poll(async () => (await journal(page)).life.wearables.records.length).toBe(1)
  await page.getByRole('button', { name: /Remove Distance/ }).click()
  await page.getByRole('button', { name: 'Remove reading' }).click()
  await expect.poll(async () => (await journal(page)).life.wearables.records.length).toBe(0)
  await page.getByRole('button', { name: 'Undo removal' }).click()
  await expect.poll(async () => (await journal(page)).life.wearables.records.length).toBe(1)
  expect((await journal(page)).health[today].steps).toBe(508)
})

test('Devices · narrow width with enlarged text and the keyboard manual path', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, false)
  await page.addStyleTag({ content: 'html {font-size:200%!important}' })
  const field = page.getByRole('textbox', { name: /Steps/ })
  await field.fill('0')
  await field.press('Enter')
  await expect(page.getByRole('button', { name: 'Add 1 to journal' })).toBeVisible()
  const overflow = () =>
    page.locator('.wearables-page').evaluate((root) => {
      const { left, right } = root.getBoundingClientRect()
      return [...root.querySelectorAll('input,button,section,summary,li,h1')]
        .filter((el) => {
          const box = el.getBoundingClientRect()
          return box.width && (box.left < left - 1 || box.right > Math.min(innerWidth, right) + 1)
        })
        .map((el) => el.textContent?.slice(0, 24) || el.tagName)
    })
  expect(await overflow()).toEqual([])
  await page.getByRole('button', { name: 'Add 1 to journal' }).click()
  await expect(page.getByText('0 steps', { exact: true })).toBeVisible()
  expect(await overflow()).toEqual([])
})
