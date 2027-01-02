import { test, expect, type Page } from '@playwright/test'
import { emptyData } from '../src/lib/model.ts'

const today = '2027-01-04'
async function openScreen(page: Page) {
  await page.clock.setFixedTime(new Date('2027-01-04T17:45:00Z'))
  const journal = emptyData()
  journal.limits = [{ id: 'l1', pkg: 'org.clips', name: 'Clips', minutes: 0, hourMinutes: 30 }]
  journal.appLabels = { 'pkg:org.clips': 'distracted' }
  await page.addInitScript(
    ({ journal, today }) => {
      if (!localStorage.getItem('daybloom.v1.journal'))
        localStorage.setItem('daybloom.v1.journal', JSON.stringify(journal))
      localStorage.setItem('daybloom.v1.mode', 'journal')
      const at = (clock: string) => Date.parse(today + 'T' + clock + ':00')
      const until = at('12:43')
      let allowed = true
      const events = [
        ['07:20', 'off'],
        ['10:04', 'on'],
        ['10:05', 'unlock'],
        ['10:08', 'lock'],
        ['10:09', 'unlock'],
        ['10:38', 'off'],
        ['12:12', 'on'],
      ].map(([clock, kind]) => ({ at: at(clock), kind }))
      const hourly = [...Array(10).fill(0), 25, ...Array(13).fill(0)]
      const usage = {
        source: 'device',
        updatedAt: until,
        minutes: 25,
        hourly,
        pickups: 2,
        partial: false,
        apps: [
          { name: 'Clips', pkg: 'org.clips', minutes: 25, opens: 2, hourly },
          { name: 'Reader', pkg: 'org.read', minutes: 9, opens: 1 },
        ],
      }
      const respond = () =>
        window.dispatchEvent(
          new CustomEvent('bloom-usage', {
            detail: allowed
              ? {
                  usage: { [today]: usage },
                  screen: { zone: 'America/New_York', from: at('00:00'), until, truncated: false, events },
                }
              : { error: 'permission' },
          }),
        )
      Object.defineProperty(window, 'Daybloom', {
        value: {
          access: () => allowed,
          notifications: () => false,
          schedule: () => {},
          icon: () => '',
          limitWatch: () => {},
          limitSupport: () => '{"block":false,"nudge":false}',
          queryUsage: () => queueMicrotask(respond),
        },
      })
      window.addEventListener('fixture-revoke', () => {
        allowed = false
        respond()
        window.dispatchEvent(new Event('bloom-resume'))
      })
    },
    { journal, today },
  )
  await page.goto('/#screen')
  await expect(page.getByRole('heading', { name: 'Screen time', exact: true }).first()).toBeVisible()
}
test('Screen · separate wall clock, overlapping apps, observed screen-free hours, revocation and ephemeral intent', async ({
  page,
}) => {
  await openScreen(page)
  const activity = page.getByRole('region', { name: 'Phone activity' })
  await expect(activity.getByText('25m', { exact: true })).toBeVisible()
  await expect(activity.getByText('34m', { exact: true })).toBeVisible()
  await expect(page.getByText(/hour peak 25 \/ 30 min/)).toBeVisible()
  await expect(page.getByText('Below the limit')).toBeVisible()
  await activity.getByText('Screen-free hours', { exact: true }).click()
  await activity.getByLabel('Awake from').fill('08:00')
  await activity.getByLabel('Until').fill('18:00')
  await expect(activity.getByText('3 of 4 hours screen-free')).toBeVisible()
  await expect(activity.getByText('2 unlocks in 4 min')).toBeVisible()
  await activity.getByText('Tag app use', { exact: true }).click()
  await activity.getByLabel('Intent for Reader').selectOption('learning')
  await expect(activity.getByText('Learning · 9m')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('daybloom.v1.journal'))).not.toContain(
    '"kind":"unlock"',
  )
  await page.evaluate(() => {
    window.dispatchEvent(new Event('fixture-revoke'))
  })
  await expect(activity.getByText('3 of 4 hours screen-free')).toHaveCount(0)
  await expect(activity.getByText(/2 unlocks in 4 min/)).toHaveCount(0)
  await page.reload()
  await activity.getByText('Tag app use', { exact: true }).click()
  await expect(activity.getByLabel('Intent for Reader')).toHaveValue('')
})
