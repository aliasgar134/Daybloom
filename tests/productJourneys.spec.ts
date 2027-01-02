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
    await region.evaluate(el => window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 90)))
    await capture(page, info, route)
    const stored = await current(page)
    expect(stored.growth.habits).toEqual(data.growth.habits)
    expect(stored.tasks).toEqual(data.tasks)
    expect(stored.life?.notes).toEqual(data.life?.notes)
  }
})
