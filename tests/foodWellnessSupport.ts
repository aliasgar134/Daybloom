import { expect, type Page, type Locator } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { emptyData, type Data } from '../src/lib/model.ts'

export const day = '2027-01-02'
export const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: typeof name === 'string' })
export const sheet = (page: Page) => page.getByRole('dialog')
export const journal = (p: Page) =>
  p.evaluate((): Data => JSON.parse(localStorage.getItem('daybloom.v1.journal') || '{}'))
export async function visit(page: Page, route = 'food', data = emptyData()) {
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
export async function accessible(p: Page, selector: string) {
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
export async function noOverflow(p: Page) {
  expect(await p.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  const clipped = await p
    .locator('.db-food-page,.card,dialog[open],.sheet-body,.food-hit,.db-quantity,.db-macro,.db-food-heading')
    .evaluateAll((nodes) =>
      nodes.filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map((el) => el.className),
    )
  expect(clipped).toEqual([])
}
