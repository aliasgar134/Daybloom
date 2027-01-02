import { useState } from 'react'
import { Check, Heart, Leaf, NotebookPen, Pencil, Plus, SunMoon } from 'lucide-react'
import { Button, CardTitle, DateSwitch, DeleteControl, LinkButton, Segments } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { formatDate } from '../lib/dates.ts'
import type { SkinEntry, SkinState } from '../lib/life.ts'
import { skinConcerns, skinTypes } from '../lib/maintenance.ts'
import { newId } from '../lib/model.ts'
import { recordSkin, skinReview, writeSkin } from '../lib/wellnessSkin.ts'
import { WellnessArt } from './WellnessArt.tsx'
import { ProductShelf, Routines, type SkinProps } from './WellnessRoutine.tsx'
import './wellnessSkin.css'

const ratings = ['Very uncomfortable', 'Uncomfortable', 'Okay', 'Good', 'Comfortable']
const views = [
  ['journal', 'Journal'],
  ['routines', 'Routines'],
  ['shelf', 'Products'],
] as const
const status = [
  ['none', 'Unset'],
  ['yes', 'Done'],
  ['no', 'Skipped'],
] as const
const mixed = (items: string[], id: string) =>
  items.includes(id) ? items.filter((s) => s !== id) : [...items, id]
const label = (d: string) => formatDate(d, { month: 'short', day: 'numeric' })
function Profile({ skin, commit, readonly }: SkinProps) {
  const [type, pick] = useState(skin.skinType ?? '')
  const [tags, choose] = useState(skin.concerns)
  function save() {
    if (skin.skinType === type && skin.concerns === tags) return
    commit({ ...skin, skinType: type || undefined, concerns: tags }, 'Preferences saved')
  }
  return (
    <section className="card db-skin-profile">
      <CardTitle icon={Leaf} tone="green" title="My skin" />
      <p className="db-well-hint">
        Your own description, if useful. A journal can’t diagnose a skin condition or identify what caused a
        change.
      </p>
      <details>
        <summary>Skin type & concerns</summary>
        <div className="form">
          <label>
            Skin type
            <select disabled={readonly} value={type} onChange={(e) => pick(e.target.value)}>
              <option value="">Leave blank</option>
              {Array.from(new Set([...skinTypes, ...(skin.skinType ? [skin.skinType] : [])])).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>What would you like to track?</legend>
            <div className="db-soft-options">
              {Array.from(new Set([...skinConcerns, ...skin.concerns])).map((item) => (
                <button
                  key={item}
                  disabled={readonly}
                  aria-pressed={tags.includes(item)}
                  type="button"
                  onClick={() => choose(mixed(tags, item))}
                >
                  {item}
                </button>
              ))}
            </div>
          </fieldset>
          {!readonly && (
            <Button
              tone="soft"
              disabled={type === (skin.skinType ?? '') && tags === skin.concerns}
              onClick={save}
            >
              Save preferences
            </Button>
          )}
        </div>
      </details>
      <details>
        <summary>Keeping useful notes</summary>
        <p className="db-well-hint">
          Record how your skin felt, what you used and anything else you noticed. A change after a new product
          can have other explanations. Follow the product label and ask a healthcare professional about
          persistent, painful or worsening symptoms.
        </p>
      </details>
      <p className="db-well-hint">
        Skin entries, preferences and products are part of your regular journal backup. Leave out sensitive
        details.
      </p>
    </section>
  )
}
function EntryEditor({
  day,
  current,
  skin,
  commit,
  close,
}: SkinProps & { day: string; current?: SkinEntry; close: () => void }) {
  const { today } = useApp()
  const [mood, rate] = useState(current?.mood)
  const [concern, observe] = useState(current?.concern ?? '')
  const [note, write] = useState(current?.note ?? '')
  const [used, setProducts] = useState(current?.products ?? [])
  const [checked, mark] = useState<(typeof status)[number][0]>(
    current?.routineDone === undefined ? 'none' : current.routineDone ? 'yes' : 'no',
  )
  const [filter, search] = useState('')
  const [limit, more] = useState(8)
  const [error, warn] = useState('')
  const products = skin.products.filter((p) =>
    (p.name + ' ' + p.kind).toLowerCase().includes(filter.trim().toLowerCase()),
  )
  function save() {
    const entry: SkinEntry = {
      ...current,
      id: current?.id ?? newId(),
      day,
      mood,
      concern: concern.trim() || undefined,
      note: note.trim() || undefined,
      products: used,
      routineDone: checked === 'none' ? undefined : checked === 'yes',
    }
    const next = recordSkin(skin, today, entry, current)
    if (!next || !commit(next, current ? 'Observation updated' : 'Observation saved'))
      return warn(
        'Add at least one observation, product or routine status. Check that this date and entry are still available.',
      )
    close()
  }
  return (
    <form
      className="form db-skin-form"
      aria-label="Skin observation"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <fieldset>
        <legend>How did your skin feel?</legend>
        <div className="db-soft-options">
          {ratings.map((item, i) => (
            <button
              type="button"
              key={item}
              aria-pressed={mood === i + 1}
              onClick={() => rate(mood === i + 1 ? undefined : i + 1)}
            >
              {item}
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        What you noticed
        <input type="text" maxLength={120} value={concern} onChange={(e) => observe(e.target.value)} />
      </label>
      <label>
        Journal note
        <textarea maxLength={2000} rows={3} value={note} onChange={(e) => write(e.target.value)} />
      </label>
      <p className="db-well-hint">Included in regular backups. Leave out private details.</p>
      <fieldset>
        <legend>Routine status (optional)</legend>
        <Segments values={status} value={checked} label="Routine status" onChange={mark} />
      </fieldset>
      {skin.products.length > 0 && (
        <fieldset className="db-used">
          <legend>Products actually used · {used.length}</legend>
          {skin.products.length > 8 && (
            <label>
              Search your shelf
              <input
                type="search"
                maxLength={90}
                value={filter}
                onChange={(e) => {
                  search(e.target.value)
                  more(8)
                }}
              />
            </label>
          )}
          {products.slice(0, limit).map((p, i) => (
            <label className="db-tick" key={p.id + '-' + i}>
              <input
                type="checkbox"
                checked={used.includes(p.id)}
                onChange={() => setProducts(mixed(used, p.id))}
              />
              {p.name}
            </label>
          ))}
          {!products.length && <p className="db-well-hint">No matching product.</p>}
          {products.length > limit && (
            <Button tone="text" onClick={() => more(limit + 8)}>
              Show more products
            </Button>
          )}
        </fieldset>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="db-well-actions">
        <Button type="submit">
          <Check size={16} />
          Save observation
        </Button>
        <Button tone="text" onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function DayLog(props: SkinProps & { day: string }) {
  const { day, skin, commit, readonly } = props
  const { today } = useApp()
  const [edit, choose] = useState<SkinEntry | 'new'>()
  const [limit, more] = useState(5)
  const notes = skin.entries.filter((e) => e.day === day).reverse()
  return (
    <section className="card db-skin-day">
      <CardTitle icon={NotebookPen} tone="orange" title={'Journal · ' + label(day)} />
      {edit ? (
        <EntryEditor
          {...props}
          current={edit === 'new' ? undefined : edit}
          close={() => {
            choose(undefined)
            more(5)
          }}
        />
      ) : (
        <>
          {!notes.length && (
            <p className="db-well-hint">
              No observations yet. You can record just how your skin felt, or add a note and the products you
              used.
            </p>
          )}
          {!readonly && (
            <div className="db-well-actions">
              <Button onClick={() => choose('new')}>
                <Plus size={16} />
                Add observation
              </Button>
            </div>
          )}
          {notes.slice(0, limit).map((entry, i) => (
            <article key={entry.id + '-' + i} className="db-skin-item">
              <h3>{entry.mood ? ratings[entry.mood - 1] : 'Observation ' + (notes.length - i)}</h3>
              {entry.concern && <p>{entry.concern}</p>}
              {entry.routineDone !== undefined && (
                <small>Routine · {entry.routineDone ? 'Done' : 'Skipped'}</small>
              )}
              {entry.products.length > 0 && (
                <p className="db-well-hint">
                  Used ·{' '}
                  {entry.products
                    .map((id) => skin.products.find((p) => p.id === id)?.name ?? 'Unavailable product')
                    .join(', ')}
                </p>
              )}
              {entry.note && (
                <details>
                  <summary>Read note</summary>
                  <p>{entry.note}</p>
                </details>
              )}
              {!readonly && (
                <div className="db-well-actions">
                  <Button tone="soft" onClick={() => choose(entry)}>
                    <Pencil size={15} />
                    Edit observation
                  </Button>
                  <DeleteControl
                    label="Delete observation"
                    onDelete={() => commit(recordSkin(skin, today, undefined, entry), 'Observation removed')}
                  />
                </div>
              )}
            </article>
          ))}
          {notes.length > limit && (
            <Button tone="text" onClick={() => more(limit + 5)}>
              Show earlier observations
            </Button>
          )}
        </>
      )}
    </section>
  )
}

function SkinHistory({ skin, day, select }: { skin: SkinState; day: string; select: (day: string) => void }) {
  const review = skinReview(skin, day)
  const counts = new Map<string, number>()
  for (const r of review.recent) counts.set(r.day, (counts.get(r.day) ?? 0) + 1)
  const dates = Array.from(counts.keys())
  return (
    <section className="card db-skin-review">
      <CardTitle icon={Heart} title="Last 14 days" tone="coral" />
      <dl className="db-skin-counts">
        <div>
          <dt>Days logged</dt>
          <dd>{review.days}</dd>
        </div>
        <div>
          <dt>Routine done</dt>
          <dd>
            {review.completed} {review.completed === 1 ? 'day' : 'days'}
          </dd>
        </div>
      </dl>
      <p className="db-well-hint">
        {review.mean === undefined
          ? 'No comfort ratings yet.'
          : 'Mean comfort ' +
            review.mean.toFixed(1) +
            ' / 5 across ' +
            review.ratings +
            ' ' +
            (review.ratings === 1 ? 'rating.' : 'ratings.')}{' '}
        Only days you explicitly marked done count.
      </p>
      {!!dates.length && (
        <details>
          <summary>Review recorded dates</summary>
          {dates.map((d) => (
            <button className="db-skin-date" type="button" key={d} onClick={() => select(d)}>
              {label(d)} · {counts.get(d)} {counts.get(d) === 1 ? 'entry' : 'entries'}
            </button>
          ))}
        </details>
      )}
    </section>
  )
}
export function SkinPage({ panels }: { panels?: React.ReactNode }) {
  const { data, today, update, toast, navigate, sample } = useApp()
  const [view, choose] = useState<(typeof views)[number][0]>('journal')
  const [selected, pick] = useState('')
  const day = selected || today
  const skin = data.life?.skin
  if (!skin)
    return (
      <p className="card" role="alert">
        Open a current journal to use Skin.
      </p>
    )
  function commit(next: SkinState | undefined, message: string) {
    if (sample || !skin) return false
    const change = writeSkin(skin, next)
    if (!change) {
      toast('No change saved. Check the fields and available space.')
      return false
    }
    update(change.apply)
    toast(message, () => update(change.undo))
    return true
  }
  const props = { skin, commit, readonly: sample }
  return (
    <div className="page db-well-page db-skin-page">
      <header className="page-head">
        <div>
          <h1>Skin</h1>
          <p>Comfort, products and routines</p>
        </div>
        <LinkButton onClick={() => navigate('health')}>Health</LinkButton>
      </header>
      {panels}
      <div className="db-skin-tabs">
        <Segments values={views} value={view} onChange={choose} label="Skin tools" />
      </div>
      {sample && <p className="db-well-hint">Switch to your journal to make changes.</p>}
      {view === 'journal' ? (
        <>
          <div className="toolbar spread">
            <DateSwitch value={day} onChange={pick} />
            {day !== today && (
              <LinkButton arrow={false} onClick={() => pick('')}>
                Back to today
              </LinkButton>
            )}
          </div>
          <div className="page-grid">
            <div className="stack">
              <div className="db-well-split db-skin-lead">
                <div>
                  <h2>Check in with your skin</h2>
                  <p>A simple record of how it felt and what you used.</p>
                </div>
                <WellnessArt scene="care" />
              </div>
              <DayLog {...props} day={day} key={day} />
            </div>
            <div className="stack">
              <SkinHistory
                skin={skin}
                day={day}
                select={(d) => {
                  pick(d)
                  document.querySelector('.db-skin-day')?.scrollIntoView({ block: 'start' })
                }}
              />
              <Profile key={JSON.stringify([skin.skinType, skin.concerns])} {...props} />
            </div>
          </div>
        </>
      ) : view === 'shelf' ? (
        <div className="page-grid">
          <ProductShelf {...props} onPlan={() => choose('routines')} />
          <section className="card db-shelf-about">
            <div className="db-well-split">
              <div>
                <CardTitle icon={SunMoon} tone="orange" title="Plan a routine" />
                <p className="db-well-hint">
                  Choose steps for morning and evening. The journal only counts products you mark as used.
                </p>
              </div>
              <WellnessArt scene="care" />
            </div>
            <div className="db-well-actions">
              <Button tone="soft" onClick={() => choose('routines')}>
                Open routines
              </Button>
            </div>
          </section>
        </div>
      ) : (
        <>
          <p className="db-well-hint db-routine-note">
            Arrange the products on your shelf. This plan doesn’t mark any steps complete. Step notes appear
            in regular backups.
          </p>
          <Routines {...props} goToShelf={() => choose('shelf')} />
        </>
      )}
    </div>
  )
}
