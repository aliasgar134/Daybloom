import { useMemo, useState } from 'react'
import { BookOpen, ChartColumn, Leaf, Settings2, Utensils } from 'lucide-react'
import { CardTitle, IconButton, LinkButton, Progress, Segments } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { formatDate, lastDays } from '../lib/dates.ts'
import {
  diary,
  dishes,
  keys,
  nutrients,
  labelNut,
  references,
  precision,
  type Nutrient,
  type Nutrition,
  type NutritionProfile,
} from '../lib/food.ts'
import { detailedAmount, nutritionCoverage, kiloJoules } from '../lib/foodReport.ts'
import { FoodPlate } from './FoodArt.tsx'

const macro = ['protein', 'carb', 'fat', 'fiber'] as const
type Result = ReturnType<typeof diary>
type ReportProps = { result: Result; profile?: NutritionProfile }

export function MiniNutrients({
  nut,
  partial,
  profile,
}: {
  nut: Nutrition
  partial?: Set<Nutrient>
  profile?: NutritionProfile
}) {
  const ref = references(profile)
  return (
    <div className="macro-grid db-macro">
      {macro.map((key) => {
        const value = nut[key]
        const upper = ref && (key === 'carb' || key === 'fat' ? ref.high[key] : ref.reference[key])
        const known = value !== undefined
        const incomplete = known && partial?.has(key)
        return (
          <div key={key} className={'db-macro-' + key}>
            <span>{nutrients[key][0]}</span>
            <strong>
              {labelNut(nut, key)}
              {incomplete ? ' *' : ''}
            </strong>
            {upper && known && (
              <i aria-hidden>
                <i style={{ transform: 'scaleX(' + Math.min(1, value / upper) + ')' }} />
              </i>
            )}
          </div>
        )
      })}
    </div>
  )
}
export function Energy({ result, profile, day }: ReportProps & { day: string }) {
  const { open } = useApp()
  const { totals, items, partial } = result
  const ref = references(profile)?.reference
  const calories = Math.round(totals.kcal)
  const count = new Set(items.map((x) => x.entry.meal)).size
  return (
    <section className="card db-energy" aria-label="Diary totals">
      <div className="energy-lead">
        <div>
          <span>
            <Utensils size={15} aria-hidden />{' '}
            {count === 0 ? 'No meals logged' : count + ' meal' + (count === 1 ? '' : 's') + ' logged'}
          </span>
          <strong>
            {calories.toLocaleString('en-IN')} <small>kcal</small>
          </strong>
          <p>
            {ref
              ? 'Estimate · ' + ref.kcal.toLocaleString('en-IN') + ' kcal/day'
              : count
                ? Math.round(kiloJoules(totals.kcal)).toLocaleString('en-IN') + ' kJ · from your entries'
                : 'Start with a food or try the example dish.'}
          </p>
        </div>
        {count ? (
          <FoodPlate foods={items.map((i) => i.food)} priority />
        ) : (
          <button
            type="button"
            aria-label="See dal chawal example"
            className="db-example"
            onClick={() => open({ kind: 'food', day, query: 'dal chawal' })}
          >
            <FoodPlate foods={[dishes[0]]} priority decorative />
          </button>
        )}
      </div>
      <MiniNutrients nut={totals} partial={partial} profile={profile} />
      {macro.some((k) => partial.has(k) && totals[k] !== undefined) && (
        <p className="db-coverage">* Some foods have no value for this nutrient.</p>
      )}
      <LinkButton onClick={() => open({ kind: 'profileFood' })}>
        {profile ? 'Review my nutrition profile' : 'Estimate my daily needs'}
      </LinkButton>
    </section>
  )
}
export function NutrientList({ result, profile }: ReportProps) {
  const { open } = useApp()
  const { totals, partial, items } = result
  const ref = references(profile)
  return (
    <section className="card info-card db-nutrient-card">
      <CardTitle
        icon={Leaf}
        tone="green"
        title="Nutrients"
        aside={
          <IconButton
            label="Nutrition profile"
            className="outlined"
            onClick={() => open({ kind: 'profileFood' })}
          >
            <Settings2 size={18} />
          </IconButton>
        }
      />
      <p className="subtle">
        {items.length ? detailedAmount(totals, 'kcal') : 'Nothing logged for this date.'}
      </p>
      <div className="nutrition-list">
        {keys.slice(1).map((key) => {
          const max = key === 'carb' || key === 'fat' ? ref?.high[key] : undefined
          const upper = max ?? ref?.reference[key]
          const amount = totals[key]
          const range =
            ref &&
            (max
              ? ref.reference[key] + '–' + max
              : (key === 'sodium' ? 'under ' : '') + ref.reference[key].toLocaleString('en-IN'))
          const incomplete = partial.has(key) && amount !== undefined
          return (
            <div key={key}>
              <div className="spread">
                <strong>{nutrients[key][0]}</strong>
                <span>
                  {amount === undefined ? '—' : detailedAmount(totals, key)}
                  {range && (
                    <small>
                      {' '}
                      / {range} {nutrients[key][1]}
                    </small>
                  )}
                </span>
              </div>
              {upper && amount !== undefined && (
                <Progress value={amount} total={upper} tone={key === 'sodium' ? 'orange' : 'green'} />
              )}
              {incomplete && (
                <small>
                  Partial · {items.filter((i) => i.nut[key] !== undefined).length} of {items.length} entries
                </small>
              )}
            </div>
          )
        })}
      </div>
      <p className="hint nutrition-hint">
        A dash means no data.{' '}
        {ref
          ? 'Bars compare logged amounts with adult references or the upper end of a range. Sodium is a limit. A single day cannot establish a deficiency.'
          : 'Add an optional adult profile to compare estimates with daily references.'}
      </p>
    </section>
  )
}
const rangeChoices = [
  ['7', '7 days'],
  ['30', '30 days'],
  ['365', '365 days'],
] as const
const shortDay = (day: string) => formatDate(day, { day: 'numeric', month: 'short' })
export function FoodReport({ day, pick }: { day: string; pick: (day: string) => void }) {
  const { data } = useApp()
  const [range, choose] = useState<(typeof rangeChoices)[number][0]>('7')
  const report = useMemo(
    () => nutritionCoverage(data, lastDays(day, Number(range))),
    [day, range, data.diet, data.health],
  )
  const { series, entries, totals, loggedDays, waterDays, waterMl } = report
  const top = Math.max(1, ...series.slice(-7).map((item) => item.nutrients.kcal.value ?? 0))
  return (
    <div className="page-grid db-report">
      <section className="card info-card">
        <CardTitle icon={ChartColumn} tone="purple" title="Food history" />
        <Segments label="Report range" values={rangeChoices} value={range} onChange={choose} />
        <p className="subtle">
          {shortDay(series[0].day)} – {shortDay(day)} · {entries} food {entries === 1 ? 'entry' : 'entries'}
        </p>
        <div className="db-report-pair">
          <div>
            <small>Days with food</small>
            <strong>
              {loggedDays} / {range}
            </strong>
          </div>
          <div>
            <small>Days with water</small>
            <strong>
              {waterDays} / {range}
            </strong>
          </div>
        </div>
        <h3>Last 7 days</h3>
        <p className="hint">Energy logged per day in kcal. Choose a day to see its entries.</p>
        <div className="db-week-chart">
          {series.slice(-7).map((s) => {
            const value = s.nutrients.kcal.value
            return (
              <button
                type="button"
                key={s.day}
                onClick={() => pick(s.day)}
                aria-label={
                  formatDate(s.day) +
                  (value === undefined ? ', no food logged' : ', ' + precision(value) + ' kcal')
                }
              >
                <b>{value === undefined ? '—' : Math.round(value).toLocaleString('en-IN')}</b>
                <span aria-hidden className="db-week-stick">
                  {value !== undefined && <i style={{ height: Math.max(2, (100 * value) / top) + '%' }} />}
                </span>
                <small>{formatDate(s.day, { weekday: 'short' })}</small>
              </button>
            )
          })}
        </div>
        <p className="hint">A dash means no food was logged. A day with entries may still be incomplete.</p>
      </section>
      <section className="card info-card">
        <CardTitle icon={BookOpen} title="Recorded totals" tone="green" />
        <p className="subtle">
          Totals over {range} days. Coverage counts entries with a value for each nutrient.
        </p>
        <dl className="db-totals">
          {keys.map((key) => {
            const r = totals[key]
            return (
              <div key={key}>
                <dt>{nutrients[key][0]}</dt>
                <dd>
                  {r.state === 'missing' ? 'Unknown' : detailedAmount({ [key]: r.value }, key)}
                  <small>
                    {r.state === 'partial' ? 'Partial · ' : ''}
                    {r.known} of {r.total} entries
                  </small>
                </dd>
              </div>
            )
          })}
          <div>
            <dt>Water</dt>
            <dd>
              {waterMl === undefined ? 'Unknown' : waterMl.toLocaleString('en-IN') + ' ml'}
              <small>
                {waterDays} of {range} days
              </small>
            </dd>
          </div>
        </dl>
        <p className="hint">Only Health water entries count. Unconfirmed sips and plans stay separate.</p>
      </section>
    </div>
  )
}
