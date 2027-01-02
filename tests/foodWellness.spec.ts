import { test, expect, type Page, type Locator } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { emptyData, type Data } from '../src/lib/model.ts'

const day = '2027-01-02'
const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: typeof name === 'string' })
const sheet = (page: Page) => page.getByRole('dialog')
const journal = (p: Page) =>
  p.evaluate((): Data => JSON.parse(localStorage.getItem('daybloom.v1.journal') || '{}'))
async function visit(page: Page, route = 'food', data = emptyData()) {
  page.on('pageerror', (err) => {
    throw err
  })
  await page.clock.setFixedTime(new Date(day + 'T15:00:00Z'))
  await page.addInitScript((initial: Data) => {
    if (!localStorage.getItem('daybloom.v1.journal')) {
      localStorage.setItem('daybloom.v1.mode', 'journal')
      localStorage.setItem('daybloom.v1.journal', JSON.stringify(initial))
    }
  }, data)
  await page.goto('/#' + route)
  await expect(page.locator('.page').first()).toBeVisible()
}
async function accessible(p: Page, selector: string) {
  const { violations } = await new AxeBuilder({ page: p })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  const issues = violations.map((v) => ({
    rule: v.id,
    items: v.nodes.slice(0, 4).map((n) => [n.target, n.failureSummary]),
  }))
  expect(issues).toEqual([])
}
async function noOverflow(p: Page) {
  expect(await p.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  const clipped = await p
    .locator('.db-food-page,.card,dialog[open],.sheet-body,.food-hit,.db-quantity,.db-macro,.db-food-heading')
    .evaluateAll((nodes) =>
      nodes.filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map((el) => el.className),
    )
  expect(clipped).toEqual([])
}
test('bounded local picker filters by source and preparation, previews, and falls back for missing art', async ({
  page,
  baseURL,
}) => {
  const requests = new Set<string>()
  page.on('request', (r) => {
    if (r.url().startsWith('http')) requests.add(r.url())
  })
  await page.route('**/food-173424.webp', (route) => route.abort())
  await visit(page)
  await button(page, 'Add to Breakfast').click()
  const s = sheet(page)
  await expect(s).toContainText('7,448 foods available offline')
  const hits = s.locator('.food-hit')
  await expect(hits).toHaveCount(12)
  await expect(hits.first().locator('img')).toHaveJSProperty('naturalWidth', 184)
  await expect(hits.nth(1).locator('.db-food-art svg')).toBeVisible()
  await button(s, 'Next').click()
  await expect(s.locator('.db-food-pager')).toContainText('2 /')
  await expect(hits).toHaveCount(12)
  await button(s, 'Recipes').click()
  await expect(hits.first()).toContainText('Dal chawal')
  await button(s, 'All types').click()
  await button(s, 'Filters').click()
  await s.getByLabel('Preparation').selectOption('Cooked')
  await s.getByLabel('Search foods').fill('168878')
  await expect(hits).toHaveCount(1)
  await button(s, 'Nutrition details for White rice, cooked').focus()
  await page.keyboard.press('Enter')
  await expect(s.locator('.db-hit-preview')).toContainText('FDC 168878 · Cooked')
  await s.getByLabel('Preparation').selectOption('Raw')
  await expect(hits).toHaveCount(0)
  await button(s, 'Reset filters').click()
  await s.getByLabel('Search foods').fill('paneer')
  await expect(hits).toHaveCount(0)
  await expect(s).toContainText('No matching foods')
  await s.getByLabel('Search foods').fill('chai')
  await expect(hits.first()).toContainText('Chai with milk & sugar')
  await noOverflow(page)
  expect([...requests].every((r) => r.startsWith(baseURL + '/'))).toBe(true)
})
test('fractional servings, favourites, undo and history keep duplicate entries distinct', async ({
  page,
}) => {
  await visit(page)
  await button(page, 'Add to Breakfast').click()
  const s = sheet(page)
  await s.getByLabel('Search foods').fill('173424')
  await button(s, 'Favourite Egg, hard-boiled').click()
  await s.locator('.food-hit .list-line').first().click()
  await button(s, '0.5×').click()
  await expect(s.locator('.nutrition-box')).toContainText('25 g total')
  await button(s, 'All nutrients').click()
  await expect(s.locator('.nutrition-list')).toContainText('kJ')
  await expect(s).toContainText('USDA · FDC 173424')
  await button(s, 'Log breakfast').click()
  await expect(page.locator('.energy-lead')).toContainText('39 kcal')
  const saved = (await journal(page)).diet.entries[0]
  expect(saved.grams).toBe(25)
  const favourites = page.locator('.db-favourites')
  await favourites.locator('summary').click()
  await favourites.getByLabel('Log to').selectOption('Breakfast')
  await favourites.getByLabel('Portions').selectOption('0.5')
  await button(favourites, 'Log Egg, hard-boiled to Breakfast').click()
  await expect(page.locator('.db-meal-line')).toHaveCount(2)
  await button(page, 'Undo').click()
  await expect(page.locator('.db-meal-line')).toHaveCount(1)
  expect((await journal(page)).diet.entries).toEqual([saved])
  await page.locator('.db-meal-line').click()
  await button(s, '2×').click()
  await button(s, 'Save changes').click()
  await expect(page.locator('.energy-lead')).toContainText('155 kcal')
  await button(page, 'Undo').click()
  await expect(page.locator('.energy-lead')).toContainText('39 kcal')
  await page.reload()
  await button(page, 'History').click()
  await button(page, '365 days').click()
  await expect(page.locator('.db-report-pair')).toContainText('1 / 365')
  await expect(page.locator('.db-totals')).toContainText('38.75 kcal')
  await expect(page.locator('.db-totals')).toContainText('0 of 365 days')
  await page.locator('.db-week-chart button').last().click()
  await expect(page.locator('.db-meal-line')).toHaveCount(1)
  expect((await journal(page)).diet.entries).toEqual([saved])
})
test('food route, keyboard details and diary pass scoped accessibility checks', async ({ page }) => {
  test.slow()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await visit(page)
  await accessible(page, '.db-food-page')
  const rows = await page
    .locator('.db-energy .db-macro>div')
    .evaluateAll((ns) => new Set(ns.map((n) => n.getBoundingClientRect().top)).size)
  expect(rows).toBe(1)
  await button(page, 'Add to Lunch').click()
  const s = sheet(page)
  await expect(s).toContainText('7,448 foods available offline')
  await accessible(page, 'dialog[open]')
  const first = s.locator('.food-hit .list-line').first()
  expect(await first.locator('.db-food-art').evaluate((el) => getComputedStyle(el).transitionDuration)).toBe(
    '0s',
  )
  await first.focus()
  await page.keyboard.press('Enter')
  await expect(s).toContainText('Log food')
  await accessible(page, 'dialog[open]')
  await noOverflow(page)
})
test('320px width and doubled text keep quantity controls and history reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 710 })
  await visit(page)
  await page.addStyleTag({ content: 'html{font-size:200%!important}' })
  await noOverflow(page)
  await button(page, 'History').click()
  await noOverflow(page)
  await button(page, 'Diary').click()
  await button(page, 'Add to Breakfast').click()
  await expect(sheet(page)).toContainText('7,448 foods available offline')
  await noOverflow(page)
  await sheet(page).locator('.food-hit .list-line').first().click()
  await button(sheet(page), '0.5×').click()
  await noOverflow(page)
  await button(sheet(page), 'Log breakfast').click()
  await expect(page.locator('.db-meal-line')).toHaveCount(1)
  await noOverflow(page)
})

test.describe('installed offline application', () => {
  test.use({ serviceWorkers: 'allow' })
  test('real cache restores the full library and food images with the network disconnected', async ({
    page,
    context,
  }) => {
    test.slow()
    await visit(page)
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBeTruthy()
    const paths = await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys()).find((name) => name.startsWith('daybloom-'))!)
      return (await cache.keys()).map((r) => new URL(r.url).pathname)
    })
    expect(paths.filter((path) => path.startsWith('/illustrations/food-'))).toHaveLength(32)
    expect(paths.find((path) => path.startsWith('/assets/catalog-'))).toBeTruthy()
    try {
      await context.setOffline(true)
      await page.reload()
      await button(page, 'Add to Dinner').click()
      const s = sheet(page)
      await expect(s).toContainText('7,448 foods available offline')
      await s.getByLabel('Search foods').fill('papaya')
      await expect(s.locator('.food-hit').first()).toContainText(/papaya/i)
      await s.getByLabel('Search foods').fill('171844')
      await expect(s.locator('.food-hit img')).toHaveJSProperty('naturalWidth', 184)
      await s.locator('.food-hit .list-line').click()
      await button(s, '2×').click()
      await expect(s).toContainText('136 g total')
      await button(s, 'Log dinner').click()
      await page.reload()
      await expect(page.locator('.db-meal-line')).toContainText('136 g')
    } finally {
      await context.setOffline(false)
    }
  })
})

test('meal intervals follow edits and deletes through reload and undo', async ({ page }) => {
  await visit(page)
  await button(page, 'Add to Breakfast').click()
  const s = sheet(page)
  await s.getByLabel('Search foods').fill('173424')
  await s.locator('.food-hit .list-line').first().click()
  await s.locator('.db-interval summary').click()
  await s.getByLabel('Started').fill('07:30')
  await s.getByLabel('Finished').fill('07:00')
  await button(s, 'Log breakfast').click()
  await expect(s.getByRole('alert')).toContainText('both times')
  await s.getByLabel('Finished').fill('07:55')
  await button(s, 'Log breakfast').click()
  const item = page.locator('.db-meal-line').first()
  await expect(item).toContainText('7:30 AM')
  await page.reload()
  await expect(item).toContainText('7:55 AM')
  await item.click()
  await s.locator('.db-interval summary').click()
  await s.getByLabel('Started').fill('07:40')
  await button(s, 'Save changes').click()
  await expect(item).toContainText('7:40 AM')
  await button(page, 'Undo').click()
  await expect(item).toContainText('7:30 AM')
  await item.click()
  await button(s, 'Delete').click()
  await button(s, 'Confirm').click()
  await expect(item).toHaveCount(0)
  expect((await journal(page)).life!.blocks).toHaveLength(0)
  await button(page, 'Undo').click()
  await expect(item).toContainText('7:30 AM')
  expect((await journal(page)).life!.blocks).toHaveLength(1)
})
test('pending water transfers once, shares its record with Health and remains optional', async ({ page }) => {
  const data = emptyData()
  data.life!.mealPlan.water[day] = 300
  data.health[day] = { steps: 14 }
  await visit(page, 'food', data)
  const water = page.locator('.db-water')
  await expect(water).toContainText('300 ml pending')
  await button(water, '+250 ml').click()
  await button(water, 'Move to Health').click()
  await expect(water.locator('.db-water-value')).toHaveText('550 ml')
  await expect(water).not.toContainText('pending')
  await button(page, 'Undo').click()
  await expect(water).toContainText('300 ml pending')
  await button(water, 'Discard sips').click()
  await water.locator('summary').click()
  await water.getByLabel('Water amount (ml)').fill('29999')
  await button(water, 'Add to total').click()
  await expect(water.getByRole('alert')).toContainText('30,000')
  await water.getByLabel('Water amount (ml)').fill('0')
  await button(water, 'Set total').click()
  await expect(water.locator('.db-water-value')).toHaveText('0 ml')
  await button(water, 'Clear water').click()
  await expect(water.locator('.db-water-value')).toHaveText('No entry')
  await page.reload()
  expect((await journal(page)).health[day]).toEqual({ steps: 14 })
})
