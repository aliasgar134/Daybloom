import { useState } from 'react'
import { Button, DeleteControl } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import type { RecoveryState } from '../lib/life.ts'
import { legacyChange } from '../lib/wellnessRecovery.ts'

type Target = Parameters<typeof legacyChange>[1]

function OlderList<T extends { id: string }>({
  items,
  title,
  render,
}: {
  items: T[]
  title: string
  render: (item: T, index: number) => React.ReactNode
}) {
  const [limit, more] = useState(5)
  if (!items.length) return null
  return (
    <section className="db-older-list">
      <h3>{title} · {items.length}</h3>
      {items.slice(-limit).reverse().map((item, i) => {
        const index = items.length - 1 - i
        return <article key={item.id + '-' + index}>{render(item, index)}</article>
      })}
      {items.length > limit && <Button tone="text" onClick={() => more(limit + 5)}>Show earlier items</Button>}
    </section>
  )
}

function EarlierRecords({ records }: { records: RecoveryState }) {
  const { update, toast, sample } = useApp()
  const { profile, plans, urges } = records
  const hasRecords = !!(profile || plans.length || urges.length || records.installed || records.educationSeen.length)
  function remove(target: Target) {
    if (sample) return
    const change = legacyChange(records, target)
    if (!change) return toast('This record changed. Reopen the list to review it.')
    update(change.apply)
    toast('Removed from this journal', () => update(change.undo))
  }
  if (!hasRecords) return <p role="status">No older records in this journal.</p>
  return (
    <div className="db-older-list">
      {sample && <p className="db-well-hint">Sample records are read-only here.</p>}
      {profile && (
        <article>
          <h3>Earlier profile</h3>
          <p>{profile.goal}</p>
          <p>{profile.behavior}</p>
          {profile.started && <p>Started · {profile.started}</p>}
          {profile.durationMonths !== undefined && <p>Months noted · {profile.durationMonths}</p>}
          {profile.frequency && <p>Frequency · {profile.frequency}</p>}
          {!!profile.triggers.length && <p>Situations · {profile.triggers.join(', ')}</p>}
          {!!profile.concerns.length && <p>Concerns · {profile.concerns.join(', ')}</p>}
          {!!profile.desired.length && <p>Preferences · {profile.desired.join(', ')}</p>}
          {profile.sleep !== undefined && <p>Sleep rating · {profile.sleep} / 5</p>}
          {profile.mood !== undefined && <p>Mood rating · {profile.mood} / 5</p>}
          {profile.focus !== undefined && <p>Focus rating · {profile.focus} / 5</p>}
          {!sample && <DeleteControl label="Remove profile" onDelete={() => remove({ kind: 'profile', item: profile })} />}
        </article>
      )}
      <OlderList items={plans} title="Plans" render={(plan, index) => (
        <>
          <strong>{plan.title}</strong>
          {plan.when && <p>{plan.when}</p>}
          <ol>{plan.steps.map((step, n) => <li key={n}>{step}</li>)}</ol>
          {!sample && <DeleteControl label="Remove plan" onDelete={() => remove({ kind: 'plan', index, item: plan })} />}
        </>
      )} />
      {urges.length > 0 && (
        <p className="db-well-hint">
          Earlier Capture could fill in the time, set intensity to 3 out of 5 and infer an outcome.
          These saved values may differ from what you experienced.
        </p>
      )}
      <OlderList items={urges} title="Earlier check-ins" render={(event, index) => (
        <>
          <strong>{event.day} · {event.time}</strong>
          <p>Saved intensity · {event.intensity} / 5</p>
          <p>Marked as resisted · {event.resisted ? 'Yes' : 'No'}</p>
          {event.trigger && <p>Situation · {event.trigger}</p>}
          {event.strategy && <p>Strategy · {event.strategy}</p>}
          {event.note && <p>{event.note}</p>}
          {!sample && <DeleteControl label="Remove check-in" onDelete={() => remove({ kind: 'event', index, item: event })} />}
        </>
      )} />
      {!sample && (
        <details>
          <summary>Clear older records</summary>
          <p>
            Removes the earlier profile, plans, check-ins and guide progress in this journal.
            Encrypted notes, capture history and previously saved backups stay unchanged.
          </p>
          <DeleteControl label="Remove all older records" onDelete={() => remove({ kind: 'all' })} />
        </details>
      )}
    </div>
  )
}

export function LegacyReview() {
  const { data } = useApp()
  const [show, reveal] = useState(false)
  const records = data.life?.recovery
  return (
    <section className="card db-older" aria-label="Earlier record review">
      <h2>Earlier records</h2>
      <p className="db-warning">
        Older versions and ordinary capture can put sensitive information in your regular journal.
        Anyone with a regular backup may be able to read it.
      </p>
      <p className="db-well-hint">
        Review these entries somewhere private. Removing them here does not erase separate capture history,
        past backups or your encrypted notes. Restoring an older backup can bring entries back.
      </p>
      <div className="db-well-actions">
        <Button tone="outline" aria-expanded={show} onClick={() => reveal(!show)}>
          {show ? 'Hide records' : 'Reveal older records'}
        </Button>
      </div>
      {show && (records ? <EarlierRecords records={records} /> : <p>No older journal available.</p>)}
    </section>
  )
}
