import { test, expect, type Page, type TestInfo } from '@playwright/test'
import { emptyData, makeTask, type Data } from '../src/lib/model.ts'
import { everyDay, type Habit } from '../src/lib/growth.ts'
import AxeBuilder from '@axe-core/playwright'
import { createSeries } from '../src/lib/repetition.ts'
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
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  // This suite runs only on the local test server with an isolated synthetic
  // journal. Small viewport previews let the reviewer inspect the CI captures.
  if (process.env.PRODUCT_SCREEN_REVIEW === '1') {
    const jpeg = await page.screenshot({ type: 'jpeg', quality: 76, animations: 'allow' })
    const b64 = jpeg.toString('base64')
    const name = route + '-' + page.viewportSize()!.width
    for (let i = 0; i < b64.length; i += 5000)
      console.log('DBFRAME', name, i, b64.length, b64.slice(i, i + 5000))
  }
  await page.screenshot({ path: info.outputPath(route + '.png'), fullPage: true, animations: 'disabled' })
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
    await region.evaluate(el => window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - (window.innerWidth < 700 ? 239 : 220)), behavior: 'instant' }))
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
  await expect(history.getByLabel('History month', { exact: true })).toHaveValue('12')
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

test('cancel leaves no blank task, invalid quick tokens cannot save, reviewed entries survive reload', async ({ page }) => {
  await loadApp(page, 'plan')
  await button(page, 'Add task').click()
  await button(page, 'Cancel').click()
  expect((await current(page)).tasks).toEqual(fixture().tasks)
  const input = page.getByLabel('Quick add task', { exact: true })
  await input.fill('Read @09:77')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await input.press('Enter')
  expect((await current(page)).tasks).toHaveLength(5)
  await input.fill('Read poetry @6pm ~25m #Study *tomorrow')
  await expect(page.locator('.db-quick-review')).toContainText('18:00')
  await input.press('Enter')
  await expect(button(page, 'Edit Read poetry')).toBeVisible()
  await expect.poll(async () => (await current(page)).tasks.at(-1)).toMatchObject({ title: 'Read poetry', day: '2027-01-03', time: '18:00', duration: 25 })
  await page.reload()
  await expect(button(page, 'Edit Read poetry')).toBeVisible()
  await expect(button(page, 'Upcoming')).toHaveAttribute('aria-pressed', 'true')
})

test('keyboard reorder, rollover and board completion act on real tasks', async ({ page }, info) => {
  await loadApp(page, 'plan')
  await button(page, 'Details for Make a grocery list').press('Alt+ArrowUp')
  const order = () => page.locator('.db-rows .task-name').allTextContents()
  await expect.poll(order).toEqual(['Make a grocery list', 'Pick up the library book', 'Water the plants'])
  await expect.poll(async () => (await current(page)).tasks[1].rank).toBe(10)
  await page.reload()
  await expect(page.locator('.db-rows .task-name').first()).toHaveText('Make a grocery list')
  await button(page, 'Review 1 overdue').click()
  await page.getByRole('checkbox', { name: /Sketch a postcard/ }).check()
  await button(page, 'Move 1 task').click()
  await expect(button(page, 'Edit Sketch a postcard')).toBeVisible()
  await button(page, 'Undo').click()
  await expect(button(page, 'Edit Sketch a postcard')).toHaveCount(0)
  await button(page, 'Board').click()
  const column = page.getByRole('region', { name: 'Done', exact: true })
  await expect(column).toContainText('Water the plants')
  await page.getByLabel('Status of Pick up the library book').selectOption('done')
  await expect(column).toContainText('Pick up the library book')
  await button(page, 'Undo').click()
  await expect(column).not.toContainText('Pick up the library book')
  await column.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await capture(page, info, 'board')
  await page.reload()
  await expect(button(page, 'Board')).toHaveAttribute('aria-pressed', 'true')
  const data = await current(page)
  expect(data.tasks.find(t => t.id === 'sketch')?.day).toBe('2026-12-31')
  expect(data.tasks.filter(t => t.done).map(t => t.id)).toEqual(['plants'])
})

test('repeat a weekly review through Plan, edit future dates, remove unfinished dates and undo', async ({ page }) => {
  await loadApp(page, 'plan', emptyData('Alex'))
  await button(page, 'Add task').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Task name').fill('Review Tally')
  await sheet.getByRole('combobox', { name: 'Repeat', exact: true }).selectOption('weekly')
  await sheet.getByLabel('Number of dates').fill('4')
  await sheet.getByText('Review all dates').click()
  await expect(sheet.locator('.db-repeat li')).toHaveCount(4)
  await sheet.locator('.db-task-details summary').click()
  await sheet.getByLabel('Section', { exact: true }).fill('Weekend')
  await sheet.getByLabel('New subtask').fill('Read totals')
  await button(page, 'Add subtask').click()
  expect((await current(page)).tasks).toHaveLength(0)
  await button(page, 'Add 4 tasks').click()
  await button(page, 'Edit Review Tally').click()
  await sheet.getByLabel('Task name').fill('Review my spending')
  await sheet.getByLabel('Also edit 3 later tasks').check()
  await button(page, 'Save changes').click()
  await button(page, 'All').click()
  const rows = page.getByRole('checkbox', { name: 'Review my spending', exact: true })
  await expect(rows).toHaveCount(4)
  await rows.last().click()
  await button(page, 'Edit Review my spending').first().click()
  await button(page, 'Remove 2 later tasks').click()
  await button(page, 'Confirm').click()
  await expect.poll(async () => (await current(page)).tasks.length).toBe(2)
  await button(page, 'Undo').click()
  await expect.poll(async () => (await current(page)).tasks.length).toBe(4)
  await page.reload()
  await expect(rows).toHaveCount(4)
  const stored = await current(page)
  expect(stored.tasks.filter(t => t.done)).toHaveLength(1)
  expect(new Set(stored.tasks.map(t => t.subtasks![0].id)).size).toBe(4)
  expect(stored.ledger.entries).toEqual([])
})

test('Today uses measured hours, offers opt-in totals and opens existing editors without writing', async ({ page }, info) => {
  const data = fixture()
  data.ledger.entries = [
    { id: 'e', day, amount: 9005, kind: 'expense', category: 'Other', method: 'UPI', note: 'Exclude this note' },
    { id: 'i', day, amount: 12400, kind: 'income', category: 'Pay', method: 'Cash', note: 'Never show here' },
  ]
  await loadApp(page, 'today', data)
  await expect(page.locator('.db-next')).toContainText('Pick up the library book')
  await expect(page.locator('.db-screen-progress')).toContainText('11 of 14')
  await expect(page.locator('.db-receipt')).toHaveCount(0)
  await button(page, 'Daily receipt').click()
  const receipt = page.getByRole('region', { name: 'Daily receipt' })
  await expect(receipt).toContainText('1 of 3 done')
  await expect(receipt).toContainText('25m')
  await expect(receipt).not.toContainText('₹')
  await expect(receipt.locator('.db-hours i')).toHaveCount(24)
  await expect(receipt.locator('.db-hours [data-hour=unknown]')).toHaveCount(10)
  await receipt.getByRole('checkbox').check()
  await expect(receipt).toContainText('₹90.05')
  await expect(receipt).not.toContainText('Exclude this note')
  await expect(receipt).not.toContainText('Pick up')
  await receipt.evaluate(el => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 235, behavior: 'instant' }))
  await capture(page, info, 'receipt')
  await button(page, 'Previous receipt').click()
  await expect(receipt.getByRole('checkbox')).not.toBeChecked()
  await expect(receipt).toContainText('No hourly device record')
  await button(page, 'Quick add').click()
  await page.locator('.db-add-grid').getByRole('button', { name: 'Task', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Task name')
  await button(page, 'Cancel').click()
  await page.reload()
  await expect(page.locator('.db-next')).toBeVisible()
  await expect(page.locator('.db-receipt')).toHaveCount(0)
  expect((await current(page)).ledger).toEqual(data.ledger)
  expect((await current(page)).tasks).toEqual(data.tasks)
})
test('unknown hourly evidence stays unknown and never requests device access', async ({ page }) => {
  const seed = fixture()
  seed.usage[day].partial = true
  await loadApp(page, 'today', seed)
  await expect(page.locator('.db-dial')).toHaveCount(0)
  await button(page, 'Daily receipt').click()
  await expect(page.locator('.db-receipt')).toContainText('partial day')
  await expect(page.locator('.db-hours')).toHaveCount(0)
  expect((await current(page)).usage[day]).toEqual(seed.usage[day])
})

test.describe('installed product routes', () => {
  test.use({ serviceWorkers: 'allow' })
  test('existing v1 tasks, habit logs and notes remain editable offline after an upgrade', async ({ page, context }) => {
    const seed = fixture()
    await loadApp(page, 'plan', { ...seed, version: 1 } as unknown as Data)
    await page.evaluate(async () => { await navigator.serviceWorker.ready })
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
    await expect(button(page, 'Edit Pick up the library book')).toBeVisible()
    await context.setOffline(true)
    try {
      await page.reload()
      await page.getByLabel('Quick add task').fill('Check shelves #Study')
      await button(page, 'Add').click()
      await expect.poll(async () => (await current(page)).tasks.length).toBe(seed.tasks.length + 1)
      await page.goto('/#habits')
      await button(page, 'Choose a shirt').click()
      await expect.poll(async () => (await current(page)).growth.habits[2].entries[day]?.steps).toEqual(['a'])
      await page.reload()
      await expect(button(page, 'Choose a shirt')).toHaveAttribute('aria-pressed', 'true')
      await page.goto('/#knowledge')
      await expect(page.locator('.knowledge-page')).toContainText('City walks')
      const stored = await current(page)
      expect(stored.version).toBe(2)
      expect(stored.tasks.slice(0, seed.tasks.length)).toEqual(seed.tasks)
      expect(stored.growth.habits.slice(0, 2)).toEqual(seed.growth.habits.slice(0, 2))
      expect(stored.life?.notes).toEqual(seed.life?.notes)
      expect(stored.usage).toEqual(seed.usage)
    } finally {
      await context.setOffline(false)
    }
  })
})

test('product surfaces reflow at compact widths and with large type, dark theme and reduced motion', async ({ page }, info) => {
  test.setTimeout(120_000)
  const mobile = info.project.name === 'android-size'
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await loadApp(page, 'today')
  const issues: string[] = []
  for (const [width, factor, dark] of (mobile ? [[320, 1, false], [360, 1.5, true], [430, 2, false]] :
    [[390, 1, true], [1280, 2, true]]) as [number, number, boolean][]) {
    await page.setViewportSize({ width, height: mobile ? 812 : 900 })
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' })
    await page.evaluate(scale => { document.documentElement.style.fontSize = (15 * scale) + 'px' }, factor)
    for (const [route, selector] of [['today', '.db-today'], ['plan', '.planning-page'], ['habits', '.habits'],
      ['calendar', '.calendar-page'], ['knowledge', '.knowledge-page']]) {
      await page.goto('/#' + route)
      const scope = page.locator(selector).first()
      await expect(scope).toBeVisible()
      await scope.evaluate(el => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 236, behavior: 'instant' }))
      if (route === 'habits') await scope.locator('details.habit-import').evaluate(el => el.setAttribute('open', ''))
      const layout = await scope.evaluate((root, width) => {
        const outer = root.getBoundingClientRect()
        const overflow = [...root.querySelectorAll<HTMLElement>('*')].filter(el => {
          const rect = el.getBoundingClientRect()
          if (!rect.width || (rect.right <= width + 1 && rect.left >= -1)) return false
          for (let p = el.parentElement; p && p !== root; p = p.parentElement)
            if (['scroll', 'auto', 'hidden', 'clip'].includes(getComputedStyle(p).overflowX)) return false
          return true
        })
        return {
          root: [Math.round(outer.left), Math.round(outer.right)],
          outside: [...new Set(overflow.map(el => el.tagName + '.' + el.className))].slice(0, 6),
          document: document.documentElement.scrollWidth,
          inner: window.innerWidth,
          size: getComputedStyle(document.documentElement).fontSize,
        }
      }, width)
      const item = route + '-' + width + ' ' + JSON.stringify(layout)
      console.log('LAYOUT', item)
      if (layout.root[1] > width + 1 || layout.root[0] < -1 || layout.outside.length) issues.push(item)
      if ((width === 320 || width === 390 || width === 430) && ['plan', 'habits', 'knowledge', 'calendar'].includes(route))
        await capture(page, info, route + (dark ? '-dark' : factor > 1 ? '-large' : '-small'))
    }
  }
  expect(issues).toEqual([])
})

test('note drafts, heading jumps, backlinks and forward history work with the keyboard', async ({ page }, info) => {
  const seed = fixture()
  await loadApp(page, 'knowledge', seed)
  const open = button(page, 'Open Weekend ideas in Journal')
  await open.focus()
  await page.keyboard.press('Enter')
  const editor = page.getByRole('dialog', { name: 'Note editor' })
  const body = editor.getByLabel('Note body')
  const title = editor.getByLabel('Note title')
  const first = '# Ideas\n[[City walks]]\n## Saturday\n- [ ] A draft'
  await body.fill(first)
  await editor.getByLabel('Tags').fill('local, weekend')
  await editor.locator('summary').click()
  await button(page, 'Saturday').click()
  await expect(body).toBeFocused()
  expect(await body.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe('## Saturday')
  await editor.locator('summary').click()
  await button(page, 'Preview').click()
  await editor.getByRole('checkbox', { name: /A draft/ }).click()
  await button(page, 'City walks').click()
  await expect(title).toHaveValue('City walks')
  await body.fill('# A second draft')
  await expect(editor.locator('.db-note-links')).toContainText('Linked from')
  await button(page, 'Back to previous note').click()
  await expect(body).toHaveValue(first.replace('[ ]', '[x]'))
  await expect(editor.getByLabel('Tags')).toHaveValue('local, weekend')
  await button(page, 'Forward to next note').click()
  await expect(body).toHaveValue('# A second draft')
  await editor.locator('.db-note-links').getByRole('button', { name: 'Weekend ideas' }).click()
  await expect(body).toHaveValue(first.replace('[ ]', '[x]'))
  await capture(page, info, 'note-editor')
  expect((await current(page)).life?.notes).toEqual(seed.life?.notes)
  await page.keyboard.press('Escape')
  await expect(editor.getByText('Discard 2 unsaved drafts?')).toBeVisible()
  await button(page, 'Keep editing').click()
  await button(page, 'Close editor').click()
  await button(page, 'Discard changes').click()
  await expect(editor).toHaveCount(0)
  await expect(open).toBeFocused()
  await page.reload()
  await expect(open).toBeVisible()
  expect((await current(page)).life?.notes).toEqual(seed.life?.notes)
})

test('duplicate saved titles offer a choice, graph activates by ID and deletion is reversible', async ({ page }) => {
  const seed = fixture()
  seed.life!.notes.push(freshNote({ ...seed.life!.notes[1], folder: 'Work', id: 'team', body: 'Team walk' }))
  seed.life!.flashcards.push({ id: 'team-card', noteId: 'team', line: 0, front: 'Where', back: 'Work',
    interval: 1, ease: 2.5, reps: 0, lapses: 0, due: day })
  await loadApp(page, 'knowledge', seed)
  const tab = page.getByRole('tab', { name: 'Notes', exact: true })
  await tab.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Graph' })).toBeFocused()
  const node = page.locator('.graph-node').filter({ hasText: 'Weekend ideas' })
  await node.press('Enter')
  await button(page, 'City walks').click()
  await expect(page.getByText('Choose a matching note')).toBeVisible()
  await page.getByRole('button', { name: /City walks.*Team walk/ }).click()
  await expect(page.getByLabel('Note body')).toHaveValue('Team walk')
  await button(page, 'Delete').click()
  await button(page, 'Delete note').click()
  await expect(button(page, 'Open City walks in Work')).toHaveCount(0)
  await expect.poll(async () => (await current(page)).life?.flashcards.length).toBe(0)
  await button(page, 'Undo').click()
  await expect(button(page, 'Open City walks in Work')).toBeVisible()
  const restored = await current(page)
  expect(restored.life?.notes).toEqual(seed.life?.notes)
  expect(restored.life?.flashcards).toEqual(seed.life?.flashcards)
})

test('note checklist linking requires a saved line, tracks Plan both ways and survives reload', async ({ page }) => {
  await loadApp(page, 'knowledge')
  const open = button(page, 'Open City walks in Journal')
  await open.click()
  const body = page.getByLabel('Note body')
  await body.fill('# Bring along\n- [ ] Borrow a map')
  await button(page, 'Preview').click()
  await button(page, 'Add to Plan').click()
  await expect(page.getByRole('alert')).toContainText('Save the note first')
  expect((await current(page)).tasks.length).toBe(5)
  await button(page, 'Save').click()
  await open.click()
  await button(page, 'Preview').click()
  await button(page, 'Add to Plan').click()
  await expect(page.locator('.md-tasks [data-linked=true]')).toHaveCount(1)
  await page.getByRole('checkbox', { name: /Borrow a map/ }).click()
  await expect.poll(async () => (await current(page)).tasks.find(t => t.title === 'Borrow a map')?.done).toBe(true)
  await button(page, 'Close editor').click()
  await page.reload()
  await open.click()
  await expect(body).toHaveValue(/\[x\] Borrow a map \^t-/)
  await button(page, 'Close editor').click()
  await page.goto('/#today')
  await page.getByRole('checkbox', { name: 'Borrow a map' }).click()
  await expect.poll(async () => (await current(page)).life?.notes[1].body).toContain('[ ] Borrow a map ^t-')
})

test('calendar keys, tabs and daily note undo stay on the selected date', async ({ page }, info) => {
  await loadApp(page, 'calendar')
  const board = page.locator('.calendar-board')
  const date = page.getByLabel('Jump to date')
  await expect(board.locator('button[tabindex="0"]')).toHaveCount(1)
  await board.locator('[aria-pressed=true]').focus()
  for (const [key, value] of [['Home', '2026-12-28'], ['End', '2027-01-03'], ['PageDown', '2027-02-03'],
    ['Shift+PageDown', '2028-02-03'], ['ArrowUp', '2028-01-27'], ['ArrowLeft', '2028-01-26']]) {
    await page.keyboard.press(key)
    await expect(date).toHaveValue(value)
    await expect(board.locator('[data-date="' + value + '"]')).toBeFocused()
  }
  await date.fill('2000-01-01')
  await expect(button(page, 'Previous month')).toBeDisabled()
  await date.fill('2099-12-31')
  await expect(button(page, 'Next month')).toBeDisabled()
  await button(page, 'Today').click()
  await expect(date).toHaveValue(day)
  await page.getByRole('tab', { name: 'Month' }).press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Week' })).toBeFocused()
  await button(page, 'Select January 3, 2027').click()
  await expect(date).toHaveValue('2027-01-03')
  await page.getByRole('tab', { name: 'Day', exact: true }).click()
  await expect(page.locator('.db-calendar-step')).toContainText('January 3, 2027')
  await expect(page.locator('.db-day-timeline')).toContainText('Review chapter three')
  await button(page, 'Write a note').click()
  await page.getByLabel('Daily note', { exact: true }).fill('Use the library desk')
  await button(page, 'Save note').click()
  await expect(page.locator('.note-text')).toHaveText('Use the library desk')
  await button(page, 'Undo').click()
  await expect.poll(async () => (await current(page)).growth.notes['2027-01-03']).toBeUndefined()
  await page.getByRole('tab', { name: 'Agenda' }).click()
  await expect(page.locator('.db-agenda')).toContainText('Review chapter three')
  await expect(page.locator('.db-agenda')).not.toContainText('Pick up the library book')
  await capture(page, info, 'agenda')
})

test('recurring calendar dates edit the selected saved task, without creating a blank item', async ({ page }) => {
  const data = fixture()
  const series = createSeries(makeTask({ title: 'Library stop' }, day), { rule: 'weekly', count: 3 })
  data.tasks.push(...series)
  await loadApp(page, 'calendar', data)
  await button(page, 'Edit Library stop on January 9, 2027').click()
  const editor = page.getByRole('dialog')
  await expect(editor.getByLabel('Task name')).toHaveValue('Library stop')
  await expect(editor.getByLabel('Date', { exact: true })).toHaveValue('2027-01-09')
  await editor.getByLabel('Task name').fill('Pick up the atlas')
  await button(page, 'Save changes').click()
  await expect(button(page, 'Edit Pick up the atlas on January 9, 2027')).toBeVisible()
  const stored = await current(page)
  expect(stored.tasks.length).toBe(data.tasks.length)
  expect(stored.tasks.find(t => t.id === series[0].id)).toEqual(series[0])
  expect(stored.tasks.find(t => t.id === series[1].id)?.title).toBe('Pick up the atlas')
  expect(stored.tasks.find(t => t.id === series[2].id)).toEqual(series[2])
})

test('choosing a day in an older week keeps its ring selected', async ({ page }) => {
  await loadApp(page, 'habits')
  await button(page, 'Earlier week').click()
  const cells = page.locator('.week-strip-day')
  const earlier = await cells.nth(3).getAttribute('aria-label')
  await cells.nth(3).click()
  await expect(page.locator('.week-strip-day[aria-pressed=true]')).toHaveAttribute('aria-label', earlier!)
  await expect(page.getByLabel('Choose date')).toHaveValue('2026-12-23')
  await button(page, 'Back to today').click()
  await expect(page.locator('.week-strip-day.today')).toHaveAttribute('aria-pressed', 'true')
})

test('product pages meet automated WCAG checks in light and dark themes', async ({ page }) => {
  test.setTimeout(180_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await loadApp(page, 'today')
  const violations: string[] = []
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    for (const [route, selector] of [['today', '.db-today'], ['plan', '.planning-page'], ['calendar', '.calendar-page'],
      ['habits', '.habits'], ['knowledge', '.knowledge-page'], ['editor', '.db-note-sheet']]) {
      if (route === 'editor') await button(page, 'Open Weekend ideas in Journal').click()
      else await page.goto('/#' + route)
      await expect(page.locator(selector)).toBeVisible()
      const results = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      for (const violation of results.violations) {
        const issue = theme + ' ' + route + ' ' + violation.id + ' ' + violation.nodes.length
        console.log('PRODUCT_AXE', issue, JSON.stringify(violation.nodes.slice(0, 10).map(n => [n.target, n.failureSummary])))
        violations.push(issue)
      }
      if (route === 'editor') await button(page, 'Close editor').click()
    }
  }
  expect(violations).toEqual([])
})
