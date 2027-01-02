import { test, expect, type Page } from '@playwright/test'
import { emptyData } from '../src/lib/model.ts'
import { lastDays, offset } from '../src/lib/dates.ts'
import { day, button, sheet, journal, visit, accessible, noOverflow } from './foodWellnessSupport.ts'

async function largeText(p: Page) {
  await p.setViewportSize({ width: 320, height: 844 })
  await noOverflow(p)
  await p.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await noOverflow(p)
}

test('health check-in can be partial and undone without making up a level or a completion', async ({
  page,
}) => {
  await visit(page, 'health')
  await button(page, /Energy Add/).click()
  const panel = sheet(page)
  await expect(panel.locator('.energy-options [aria-pressed=true]')).toHaveCount(0)
  await expect(panel.getByLabel('Hours slept')).toHaveValue('')
  await button(panel, 'Very low').click()
  await panel.getByLabel('Steps', { exact: true }).fill('0')
  await panel.getByLabel('Water in milliliters').fill('400')
  await button(panel, 'Save check-in').click()
  await expect(button(page, /Energy Very low/)).toBeVisible()
  expect((await journal(page)).health[day]).toEqual({ steps: 0, energy: 1, water: 400 })
  const before = await journal(page)
  for (const mode of ['Rest', 'Travel', 'Sick day']) {
    await button(page, mode).click()
    await expect(button(page, mode)).toHaveAttribute('aria-pressed', 'true')
  }
  await button(page, 'Quiet').click()
  await expect(page.locator('.db-choice-reply')).toContainText('Rest your eyes')
  await button(page, 'Take a moment').click()
  await button(page, 'I’m back').click()
  await button(page, 'Choose again').click()
  expect(await journal(page)).toEqual(before)
  await button(page, '+250 ml').click()
  await expect.poll(async () => (await journal(page)).health[day]?.water).toBe(650)
  await button(page, 'Undo').click()
  await page.reload()
  await expect(button(page, 'Sick day')).toHaveAttribute('aria-pressed', 'false')
  expect((await journal(page)).health[day]).toEqual({ steps: 0, energy: 1, water: 400 })
  await button(page, 'Edit').click()
  await button(panel, 'Clear day').click()
  await button(panel, 'Confirm').click()
  await expect(button(page, /Energy Add/)).toBeVisible()
  await button(page, 'Undo').click()
  await expect(button(page, /Energy Very low/)).toBeVisible()
})

test('source readings, zeroes, timestamps and paired nights are traceable and accessible', async ({
  page,
}) => {
  const data = emptyData()
  for (const [i, date] of lastDays(day, 8).entries()) {
    data.health[date] = { sleep: i < 4 ? 440 : 335 }
    data.usage[offset(date, -1)] = { source: 'manual', minutes: i < 4 ? 10 : 150, apps: [] }
  }
  const wear = data.life!.wearables
  wear.enabled = true
  wear.connections.push({
    kind: 'health-connect',
    connected: false,
    metrics: ['steps', 'heart-rate'],
    label: 'Health Connect',
    lastSync: Date.parse('2027-01-01T20:00:00Z'),
    id: 'test',
  })
  const row = {
    id: 'steps',
    day,
    source: 'health-connect',
    metric: 'steps',
    value: 0,
    start: day + 'T00:00:00',
    unit: 'steps',
  }
  wear.records.push(
    row,
    { ...row, id: 'a', metric: 'heart-rate', unit: 'bpm', value: 72 },
    { ...row, id: 'b', metric: 'heart-rate', unit: 'bpm', source: 'manual', value: 99 },
  )
  await visit(page, 'health', data)
  const card = page.locator('.db-readings')
  await expect(card).toContainText('Last connection sync · Health Connect')
  await expect(card).toContainText('Individual import times are unavailable')
  await expect(card).toContainText('0 steps')
  await expect(card).toContainText('72 bpm')
  await expect(card).toContainText('1 excluded')
  await card.locator('summary').first().click()
  await expect(card).toContainText('Time unavailable')
  await expect(card).not.toContainText('00:00:00')
  const pair = page.locator('.db-paired')
  await expect(pair).toContainText('8 paired nights')
  await expect(pair).toContainText('7h 20m')
  await pair.locator('summary').click()
  await expect(pair.locator('li')).toHaveCount(8)
  await accessible(page, '.db-health-page')
  await largeText(page)
})

test('check-in keyboard focus, reduced motion and blank dates on a narrow phone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 840 })
  await visit(page, 'health')
  await expect(page.locator('.db-pace .db-mode button').first()).toHaveCSS('transition-duration', '0s')
  const check = button(page, 'Check in')
  await check.focus()
  await page.keyboard.press('Enter')
  const panel = sheet(page)
  await expect(panel).toBeVisible()
  await button(panel, 'Save check-in').click()
  await expect(panel.getByRole('alert')).toContainText('Fill in at least one')
  await noOverflow(page)
  await accessible(page, '.db-check-sheet')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await button(page, 'Previous day').click()
  await expect(page.locator('.db-pace')).toHaveCount(0)
  await expect(page.locator('.db-paired')).toContainText('0 of 14 nights')
})
