// Productive, distracted or neutral labels the user sets on an app. They are the
// user's own judgement, stored per app, and never inferred from app names.
import type { AppLabel, Usage, UsageApp } from './model.ts'

export const appLabelOptions: { id: AppLabel | ''; text: string }[] = [
  { id: '', text: 'No label' },
  { id: 'productive', text: 'Productive' },
  { id: 'neutral', text: 'Neutral' },
  { id: 'distracted', text: 'Distracted' },
]

/** Package name when known (device rows), otherwise the trimmed, lower-cased name. */
export function labelKey(app: Pick<UsageApp, 'name' | 'pkg'>) {
  return app.pkg ? 'pkg:' + app.pkg : 'name:' + app.name.trim().toLowerCase()
}

export function labelOf(labels: Record<string, AppLabel> | undefined, app: Pick<UsageApp, 'name' | 'pkg'>) {
  return labels?.[labelKey(app)]
}

/** Minutes per label for one day. Apps can overlap, so these can add up to more than
 * the device total. Unlabelled minutes are reported separately, never guessed. */
export function labelTotals(usage: Usage | undefined, labels: Record<string, AppLabel> | undefined) {
  const totals = { productive: 0, neutral: 0, distracted: 0, unlabelled: 0 }
  for (const app of usage?.apps ?? []) {
    const label = labelOf(labels, app)
    if (label) totals[label] += app.minutes
    else totals.unlabelled += app.minutes
  }
  return totals
}
