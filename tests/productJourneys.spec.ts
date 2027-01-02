import { test, expect, type Page, type TestInfo } from '@playwright/test'
import { emptyData, makeTask, type Data } from '../src/lib/model.ts'
import { everyDay, type Habit } from '../src/lib/growth.ts'
import { freshNote } from '../src/lib/life.ts'

const day = '2027-01-02'
const instant = '2027-01-02T19:25:00Z'
const key = 'daybloom.v1.journal'

function fixture() {
  const data = emptyData('Alex')
  data.tasks = [
    { ...makeTask({ title: 'Pick up the library book', duration: 15, category: 'Personal' }, day), id: 'book', important: true },
    { ...makeTask({ title: 'Make a grocery list', category: 'Personal' }, day), id: 'list' },
    { ...makeTask({ title: 'Water the plants', done: true }, day), id: 'plants' },
    { ...makeTask({ title: 'Sketch a postcard' }, '2026-12-31'), id: 'sketch' },
    { ...makeTask({ title: 'Review chapter three', category: 'Study', time: '15:45' }, '2027-01-03'), id: 'review' },
  ]
  const walk: Habit = {
    id: 'walk', name: 'Morning walk', kind: 'build', target: 1, unit: '', days: [...everyDay],
    start: '2026-12-20', pauses: [], reason: '', icon: 'leaf',
    entries: { '2026-12-31': { value: 1 }, '2027-01-01': { rest: true }, [day]: { value: 1, at: '08:40' } },
  }
  data.growth.habits = [
    walk,
    { ...walk, id: 'read', name: 'Read a book', kind: 'count', unit: 'pages', target: 12, icon: 'book',
      entries: { '2027-01-01': { value: 14 }, [day]: { value: 4 } } },
    { ...walk, id: 'prep', name: 'Set out tomorrow’s clothes', icon: 'moon', entries: {},
      steps: [{ id: 'a', title: 'Choose a shirt' }, { id: 'b', title: 'Pack the bag' }] },
  ]
  data.life!.notes = [
    freshNote({ id: 'ideas', title: 'Weekend ideas', body: 'Try a new place from [[City walks]].', created: day, updated: day }),
    freshNote({ id: 'routes', title: 'City walks', body: 'Riverside, park and the old library.', created: day, updated: day }),
  ]
  data.sessions = [{ day, minutes: 25, finished: Date.parse('2027-01-02T16:00:00Z') }]
  data.usage[day] = {
    minutes: 45, source: 'device', apps: [], updatedAt: Date.parse(instant),
    hourly: [0, 0, 0, 0, 0, 0, 0, 0, 15, 0, 20, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  }
  return data
}

async function loadApp(page: Page, route: string, seed = fixture()) {
  page.on('pageerror', error => { throw error })
  await page.clock.setFixedTime(new Date(instant))
  await page.addInitScript(({ seed, key }) => {
    if (localStorage.getItem(key) == null) {
      localStorage.setItem('daybloom.v1.mode', 'journal')
      localStorage.setItem(key, JSON.stringify(seed))
    }
  }, { seed, key })
  await page.goto('/#' + route)
  await expect(page.locator('.personal-footer')).toBeAttached()
  await page.evaluate(() => document.fonts.ready.then(() => true))
}

const current = (page: Page) =>
  page.evaluate((k): Data => JSON.parse(localStorage.getItem(k) || '{}'), key)

async function capture(page: Page, info: TestInfo, route: string) {
  await page.screenshot({ path: info.outputPath(route + '.png'), fullPage: true, animations: 'disabled' })
  // This suite runs only on the local test server with an isolated synthetic
  // journal. Small viewport previews let the reviewer inspect the CI captures.
  if (process.env.PRODUCT_SCREEN_REVIEW === '1') {
    const jpeg = await page.screenshot({ type: 'jpeg', quality: 76, animations: 'disabled' })
    const b64 = jpeg.toString('base64')
    const name = route + '-' + page.viewportSize()!.width
    for (let i = 0; i < b64.length; i += 5000)
      console.log('DBFRAME', name, i, b64.length, b64.slice(i, i + 5000))
  }
}

test('synthetic journal renders each product surface and survives navigation', async ({ page }, info) => {
  const data = fixture()
  await loadApp(page, 'today', data)
  for (const [route, selector] of [
    ['today', '.task-card'],
    ['plan', '.planning-page'],
    ['habits', '.habits'],
    ['calendar', '.calendar-page'],
    ['knowledge', '.knowledge-page'],
  ]) {
    if (route !== 'today') await page.goto('/#' + route)
    const region = page.locator(selector).first()
    await expect(region).toBeVisible()
    await region.evaluate(el => window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - (window.innerWidth < 700 ? 239 : 104)), behavior: 'instant' }))
    console.log('POSITION', route, await region.evaluate(el => [window.scrollY, el.getBoundingClientRect().top, innerWidth, document.documentElement.scrollWidth]))
    await capture(page, info, route)
    const stored = await current(page)
    expect(stored.growth.habits).toEqual(data.growth.habits)
    expect(stored.tasks).toEqual(data.tasks)
    expect(stored.life?.notes).toEqual(data.life?.notes)
  }
})

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('a reviewed break preserves existing logs and supports Undo', async ({ page }, info) => {
  await loadApp(page, 'habits')
  await button(page, 'Plan a break').click()
  await button(page, 'Travel').click()
  const section = page.locator('.db-break')
  await expect(section.locator('input[type="number"]')).toHaveValue('3')
  await section.locator('input[type="number"]').fill('1')
  await expect(section.getByRole('checkbox')).toHaveCount(1)
  await section.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await capture(page, info, 'break')
  await button(page, 'Save 1 rest day').click()
  await expect.poll(async () => (await current(page)).growth.habits[2].entries[day]).toEqual({ rest: true })
  expect((await current(page)).growth.habits.slice(0, 2)).toEqual(fixture().growth.habits.slice(0, 2))
  await button(page, 'Undo').click()
  await expect.poll(async () => (await current(page)).growth.habits).toEqual(fixture().growth.habits)
  await button(page, 'Plan a break').click()
  await button(page, 'Sick').click()
  await expect(section.locator('input[type="number"]')).toHaveValue('2')
  await button(page, 'Save 4 rest days').click()
  await expect.poll(async () => (await current(page)).growth.habits[0].entries['2027-01-03']).toEqual({ rest: true })
  await page.reload()
  await expect(page.locator('.habit-summary')).toContainText('1 of 2 completed')
  await button(page, 'Plan a break').click()
  await button(page, 'Resume').click()
  await section.locator('input[type="number"]').fill('2')
  await button(page, 'Remove 4 rest days').click()
  await expect.poll(async () => (await current(page)).growth.habits).toEqual(fixture().growth.habits)
})

test('partial checklist survives reload, sheet cancellation leaves no change, rewards use local data', async ({ page }) => {
  await loadApp(page, 'habits')
  await button(page, 'Choose a shirt').click()
  const existing = async () => (await current(page)).growth.habits[2].entries[day]
  await expect.poll(existing).toMatchObject({ steps: ['a'] })
  expect((await existing()).value).toBeUndefined()
  await page.reload()
  await expect(button(page, 'Choose a shirt')).toHaveAttribute('aria-pressed', 'true')
  const card = page.locator('.habit-card').filter({ hasText: 'Set out tomorrow' })
  await card.getByRole('button', { name: 'Check in', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Pack the bag' }).click()
  await dialog.getByRole('button', { name: 'Close' }).click()
  expect((await existing()).steps).toEqual(['a'])
  await button(page, 'Pack the bag').click()
  await expect.poll(existing).toMatchObject({ steps: ['a', 'b'], value: 1 })
  await page.reload()
  await expect(page.locator('.habit-summary')).toContainText('2 of 3 completed')
  await page.locator('.db-petals summary').click()
  await expect(page.locator('.db-petals')).toContainText('2 earned on this day')
  expect((await current(page)).ledger).toEqual(fixture().ledger)
})

test('review the right habit and correct a historical day by keyboard', async ({ page }, info) => {
  await loadApp(page, 'habits')
  await page.getByLabel('Habit to review').selectOption('read')
  const heat = page.locator('.year-heat')
  await expect(heat.locator('[tabindex="0"]')).toHaveCount(1)
  await heat.locator('[tabindex="0"]').focus()
  await page.keyboard.press('ArrowUp')
  await expect(heat.locator('[data-date="2027-01-01"]')).toBeFocused()
  await button(page, 'Review history').click()
  const history = page.locator('.db-history')
  await history.getByLabel('History year').selectOption('2026')
  await expect(history.getByLabel('History month')).toHaveValue('12')
  const last = history.locator('[data-day="2026-12-31"]')
  await last.focus()
  await capture(page, info, 'history')
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByLabel('Count in pages').fill('9')
  await button(page, 'Save check-in').click()
  await expect.poll(async () => (await current(page)).growth.habits[1].entries['2026-12-31']).toEqual({ value: 9 })
  await page.reload()
  await expect(page.locator('.habits')).toBeVisible()
  expect((await current(page)).growth.habits[1].entries[day]).toEqual({ value: 4 })
})
