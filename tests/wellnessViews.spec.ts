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

test('sleep editor starts blank, validates stages and keeps prior health on edit or delete', async ({
  page,
}) => {
  await visit(page, 'sleep')
  await button(page, 'Log night').click()
  const form = page.getByRole('form', { name: 'Sleep record' })
  await expect(form.getByLabel('Bedtime')).toHaveValue('')
  await expect(form.getByLabel('Wake time')).toHaveValue('')
  await expect(form.locator('.db-soft-options [aria-pressed=true]')).toHaveCount(0)
  await form.getByLabel('Bedtime').fill('23:30')
  await form.getByLabel('Wake time').fill('07:30')
  await form.getByLabel('Include stages from a sleep report').check()
  for (const [label, value] of [
    ['Deep', '85'],
    ['Light', '270'],
    ['REM', '95'],
    ['Awake', '35'],
  ]) {
    await form.getByLabel(label + ' (min)').fill(value)
  }
  await button(form, 'Save night').click()
  await expect(form.getByRole('alert')).toContainText('must match')
  await form.getByLabel('Awake (min)').fill('30')
  await button(form, 'Restful').click()
  await form.getByLabel('Also copy this duration').check()
  await expect(form).toContainText('7h 30m estimated sleep')
  await button(form, 'Save night').click()
  await expect(button(page, 'Edit night')).toBeVisible()
  await page.reload()
  const saved = await journal(page)
  expect(saved.life!.sleep[day]).toMatchObject([{ start: '2027-01-01T23:30:00', minutes: 450, quality: 5 }])
  expect(saved.health[day]).toEqual({ sleep: 450 })
  await button(page, 'Edit night').click()
  await form.getByLabel('Include stages from a sleep report').uncheck()
  await button(form, 'Duration only').click()
  await form.getByLabel('Minutes asleep').fill('410')
  await button(form, 'Save changes').click()
  await expect(page.locator('.db-night-journal')).toContainText('may overlap or disagree')
  expect((await journal(page)).health[day]?.sleep).toBe(450)
  await button(page, 'Undo').click()
  await expect(page.locator('.db-night-journal')).toContainText('Restful')
  await button(page, 'Remove night').click()
  await button(page, 'Confirm').click()
  await expect(button(page, 'Log night')).toBeVisible()
  expect((await journal(page)).health[day]?.sleep).toBe(450)
  expect((await journal(page)).life?.sleep[day]).toBeUndefined()
  await button(page, 'Undo').click()
  expect((await journal(page)).life?.sleep[day]).toEqual(saved.life?.sleep[day])
})

test('sleep review renders gaps, imported durations and clock arithmetic on a narrow phone', async ({
  page,
}) => {
  const data = emptyData()
  data.life!.sleep[day] = [{ id: 'sample-source', day, minutes: 431, source: 'device' }]
  await visit(page, 'sleep', data)
  const book = page.locator('.db-night-journal')
  await expect(book).toContainText('7h 11m · Device')
  await expect(book).toContainText('Duration only')
  await expect(button(page, 'Edit night')).toHaveCount(0)
  await page.getByText('Bedtimes & stage estimates').click()
  await expect(page.locator('.db-night-summary')).toContainText('No bedtime recorded')
  await page.getByLabel('Wake-up goal').fill('08:00')
  await page.getByLabel('Sleep goal (min)').fill('475')
  await page.getByLabel('Wind-down time in minutes').fill('20')
  await expect(page.locator('.db-night-plan')).toContainText('23:45 the day before waking')
  await expect(page.locator('.db-night-plan')).toContainText('00:05 on the wake date')
  await button(page, 'Previous day').click()
  await button(page, 'Log night').click()
  await accessible(page, '.db-sleep-page')
  await largeText(page)
})

test('skin routines use the chosen product and observations only record explicit selections', async ({
  page,
}) => {
  await visit(page, 'skin')
  await button(page, 'Products').click()
  for (const name of ['Example A', 'Example B']) {
    await button(page, 'New product').click()
    await page.getByLabel('Product name').fill(name)
    await page.getByLabel('Product type').selectOption('Cleanser')
    await button(page, 'Save product').click()
    await expect(button(page, 'New product')).toBeVisible()
  }
  await button(page, 'Open routines').click()
  for (const i of [2, 1]) {
    await button(page, 'Add morning step').click()
    const form = page.getByRole('form', { name: 'morning step' })
    await expect(form.getByLabel('Choose product')).toHaveValue('')
    await form.getByLabel('Choose product').selectOption({ index: i })
    await button(form, 'Save step').click()
  }
  const titles = page.locator('.db-step-title h3')
  await expect(titles).toHaveText(['Example B', 'Example A'])
  await button(page, 'Move Example A earlier').click()
  await expect(titles).toHaveText(['Example A', 'Example B'])
  await button(page, 'Journal').click()
  const edit = page.getByRole('form', { name: 'Skin observation' })
  await button(page, 'Add observation').click()
  await expect(edit.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(button(edit, 'Unset')).toHaveAttribute('aria-pressed', 'true')
  await button(edit, 'Save observation').click()
  await expect(edit.getByRole('alert')).toContainText('Add at least one')
  await edit.getByLabel('Example B').check()
  await edit.getByLabel('Journal note').fill('Example for this day')
  await button(edit, 'Save observation').click()
  await page.reload()
  const skin = (await journal(page)).life!.skin
  expect(skin.entries).toEqual([
    { day, id: expect.any(String), products: [skin.products[1].id], note: 'Example for this day' },
  ])
  await expect(page.locator('.db-skin-day')).toContainText('Used · Example B')
  await button(page, 'Products').click()
  const product = page.locator('.db-skin-item').filter({ hasText: 'Example B' })
  await product.getByText('Remove product').click()
  await expect(product).toContainText('1 linked routine step')
  await button(product, 'Remove and unlink').click()
  expect((await journal(page)).life?.skin.entries[0].products).toEqual([])
  await button(page, 'Undo').click()
  expect((await journal(page)).life?.skin).toEqual(skin)
})

test('skin history edits one same-day observation and honours skipped or missing dates', async ({ page }) => {
  const data = emptyData()
  data.life!.skin.entries = ['a', 'b'].map((id) => ({ id, day, mood: 2, products: [], concern: 'Example' }))
  await visit(page, 'skin', data)
  await button(page, 'Edit observation').first().click()
  await button(page, 'Skipped').click()
  await button(page, 'Comfortable').click()
  await button(page, 'Save observation').click()
  const entries = (await journal(page)).life!.skin.entries
  expect(entries[0]).toEqual(data.life!.skin.entries[0])
  expect(entries[1]).toMatchObject({ id: 'b', routineDone: false, mood: 5 })
  await page.getByText('Skin type & concerns').click()
  await page.getByRole('combobox', { name: 'Skin type', exact: true }).selectOption('Dry')
  await button(page, 'Redness').click()
  await button(page, 'Save preferences').click()
  await expect.poll(async () => (await journal(page)).life!.skin.concerns).toEqual(['Redness'])
  await button(page, 'Delete observation').first().click()
  await button(page, 'Confirm').click()
  expect((await journal(page)).life!.skin.entries).toEqual([entries[0]])
  await button(page, 'Undo').click()
  await button(page, 'Previous day').click()
  await expect(page.locator('.db-skin-day')).toContainText('No observations yet')
  await button(page, 'Add observation').click()
  await accessible(page, '.db-skin-page')
  await largeText(page)
})
