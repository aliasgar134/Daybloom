import { useRef, useState, type FormEvent, type ChangeEvent } from 'react'
import {
  ArrowRight,
  Bell,
  BookOpen,
  ChevronRight,
  Database,
  Download,
  LockKeyhole,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { Button, Segments, Sheet, SymbolTile } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { device, exportBackup, healthSupported } from '../lib/device.ts'
import { HeartPulse, Scale } from 'lucide-react'
import { defaultGoals, emptyData, type Data, type Goals } from '../lib/model.ts'
import { hasJournal, parseRecords } from '../lib/records.ts'
import { duration } from '../lib/dates.ts'

export function Avatar({ name, avatar }: { name: string; avatar: Data['avatar'] }) {
  return (
    <span className={'avatar ' + avatar}>
      {avatar === 'alex' ? (
        <img src="/illustrations/alex.webp" alt="" />
      ) : avatar === 'flower' ? (
        <img src="/bloom.svg" alt="" />
      ) : name.trim() ? (
        name.trim().charAt(0).toUpperCase()
      ) : (
        <UserRound size={20} />
      )}
    </span>
  )
}
function SettingLink({
  icon: Icon,
  title,
  detail,
  onClick,
  danger = false,
}: {
  icon: LucideIcon
  title: string
  detail?: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button type="button" className={'setting-link ' + (danger ? 'danger-link' : '')} onClick={onClick}>
      <Icon size={20} />
      <span>
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <ChevronRight size={17} />
    </button>
  )
}
export function StartSheet({ welcome = false }: { welcome?: boolean }) {
  const { data, sample, changeSpace, open } = useApp()
  const [name, set] = useState('')
  const [goal, select] = useState(240)
  const realTasks = sample ? data.tasks.filter((t) => !t.sample) : []
  const [keep, setKeep] = useState(true)
  function submit(e: FormEvent) {
    e.preventDefault()
    const fresh = emptyData(name.trim())
    fresh.goals.screen = goal
    if (keep) fresh.tasks = realTasks
    changeSpace(false, fresh)
    if (device) open({ kind: 'access' })
  }
  return (
    <Sheet title="Welcome to Daybloom" className="welcome" locked={welcome}>
      <form className="form" onSubmit={submit}>
        <img className="sheet-art" alt="" src="/illustrations/meadow.webp" />
        <p className="subtle">
          Make room for the things you care about. Your tasks, phone habits and health journal stay on this
          device.
        </p>
        <label>
          What should we call you?
          <input
            placeholder="First name (optional)"
            maxLength={30}
            value={name}
            autoComplete="given-name"
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <fieldset>
          <legend>Daily screen time goal</legend>
          <div className="chips">
            {[120, 180, 240, 300, 360].map((t) => (
              <button type="button" key={t} aria-pressed={goal === t} onClick={() => select(t)}>
                {duration(t)}
              </button>
            ))}
          </div>
          <small className="hint">You can change all goals later.</small>
        </fieldset>
        {realTasks.length > 0 && (
          <label className="notify-line">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            Keep the {realTasks.length} {realTasks.length === 1 ? 'task' : 'tasks'} you added
          </label>
        )}
        <Button type="submit">
          Start my journal
          <ArrowRight size={17} />
        </Button>
        {welcome && (
          <Button tone="text" onClick={() => changeSpace(true)}>
            Explore a sample day
          </Button>
        )}
      </form>
    </Sheet>
  )
}
function TimeGoal({ title, value, set }: { title: string; value: number; set: (n: number) => void }) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className="columns">
        <label className="unit-input">
          <input
            aria-label={title + ' hours'}
            type="number"
            inputMode="numeric"
            required
            min={0}
            max={24}
            value={Math.floor(value / 60)}
            onFocus={(e) => e.target.select()}
            onChange={(e) => set(Number(e.target.value) * 60 + (value % 60))}
          />
          <span>hours</span>
        </label>
        <label className="unit-input">
          <input
            aria-label={title + ' minutes'}
            type="number"
            inputMode="numeric"
            required
            min={0}
            max={59}
            value={value % 60}
            onFocus={(e) => e.target.select()}
            onChange={(e) => set(Math.floor(value / 60) * 60 + Number(e.target.value))}
          />
          <span>min</span>
        </label>
      </div>
    </fieldset>
  )
}
export function SettingsSheet({ section }: { section?: 'profile' | 'goals' | 'data' | 'look' }) {
  const { data, update, open, toast, close, changeSpace, sample, status, alerts } = useApp()
  const [tab, setTab] = useState(section || 'profile')
  const [name, setName] = useState(data.name)
  const [avatar, setAvatar] = useState(data.avatar)
  const [goals, setGoals] = useState<Goals>(data.goals)
  const [error, showError] = useState('')
  const settings = data.life?.settings
  function setSettings(fn: (s: NonNullable<typeof settings>) => NonNullable<typeof settings>) {
    if (sample) return toast('Sample space is read-only.')
    update((d) => (d.life && d.life.settings ? { ...d, life: { ...d.life, settings: fn(d.life.settings) } } : d))
  }
  const upload = useRef<HTMLInputElement>(null)
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!goals.screen || !goals.sleep || goals.screen > 1440 || goals.sleep > 1440)
      return showError('Choose time goals between one minute and 24 hours.')
    update((d) => ({ ...d, name: name.trim(), avatar, goals }))
    close()
    toast('Settings saved')
  }
  async function importFile(e: ChangeEvent<HTMLInputElement>) {
    const blob = e.target.files?.[0]
    e.target.value = ''
    if (!blob) return
    try {
      if (blob.size > 10_000_000) throw new Error()
      open({ kind: 'import', records: parseRecords(await blob.text()) })
    } catch {
      showError('That backup couldn’t be read. Choose a Daybloom JSON file under 10 MB.')
    }
  }
  const saved = hasJournal()
  function switchMode() {
    if (!sample) return changeSpace(true)
    if (saved) return changeSpace(false)
    open({ kind: 'start' })
  }
  return (
    <Sheet title="Settings">
      <form className="form settings" onSubmit={submit}>
        <Segments
          label="Settings"
          values={[
            ['profile', 'Profile'],
            ['goals', 'Goals'],
            ['look', 'Look & modules'],
            ['data', 'Data & privacy'],
          ]}
          value={tab}
          onChange={(t) => {
            showError('')
            setTab(t)
          }}
        />
        {tab === 'profile' && (
          <>
            <div className="avatar-picker">
              {(['initial', 'flower', 'alex'] as const).map((a) => (
                <button
                  type="button"
                  aria-label={
                    a === 'initial'
                      ? 'Use my initial'
                      : a === 'flower'
                        ? 'Flower avatar'
                        : 'Illustrated avatar'
                  }
                  aria-pressed={avatar === a}
                  key={a}
                  onClick={() => setAvatar(a)}
                >
                  <Avatar avatar={a} name={name} />
                </button>
              ))}
            </div>
            <label>
              Display name
              <input
                type="text"
                maxLength={30}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your first name"
              />
            </label>
            <div className="settings-links">
              <SettingLink
                icon={Smartphone}
                title="Phone tracking"
                detail={
                  sample
                    ? 'Sample activity'
                    : status === 'connected'
                      ? 'Usage Access is on'
                      : device
                        ? 'Connect Android'
                        : 'Manual entry in the browser'
                }
                onClick={() => open({ kind: 'access' })}
              />
              {healthSupported && !sample && (
                <SettingLink
                  icon={HeartPulse}
                  title="Health Connect permissions"
                  detail="Import optional totals during check-ins."
                  onClick={() => device?.healthSettings()}
                />
              )}
              {device && !sample && (
                <label className="setting-link">
                  <Bell size={20} />
                  <span>
                    <strong>Task and timer reminders</strong>
                    <small>Android may delay reminders to save battery.</small>
                  </span>
                  <input
                    type="checkbox"
                    className="switch"
                    checked={alerts && data.reminders}
                    onChange={(e) => {
                      if (e.target.checked && !alerts) device?.requestNotifications()
                      else {
                        const checked = e.target.checked
                        update((d) => ({ ...d, reminders: checked }))
                      }
                    }}
                  />
                </label>
              )}
              <SettingLink icon={Sparkles} title="About Bloom AI" onClick={() => open({ kind: 'about' })} />
              <SettingLink icon={Scale} title="Legal notices & credits" onClick={() => open({ kind: 'legal' })} />
              <SettingLink
                icon={BookOpen}
                title={
                  sample ? (saved ? 'Return to my journal' : 'Start my journal') : 'Explore a sample day'
                }
                detail="Sample data stays separate from your journal."
                onClick={switchMode}
              />
            </div>
          </>
        )}
        {tab === 'goals' && (
          <>
            <p className="subtle">
              These are your own targets. Adjust them to suit your routine and any guidance from your care
              team.
            </p>
            <TimeGoal
              title="Screen time"
              value={goals.screen}
              set={(v) => setGoals({ ...goals, screen: v })}
            />
            <TimeGoal title="Sleep" value={goals.sleep} set={(v) => setGoals({ ...goals, sleep: v })} />
            <div className="columns">
              <label>
                Steps
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  max={300000}
                  value={goals.steps || ''}
                  onChange={(e) => setGoals({ ...goals, steps: Number(e.target.value) })}
                />
              </label>
              <label>
                Water (ml)
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  max={30000}
                  value={goals.water || ''}
                  onChange={(e) => setGoals({ ...goals, water: Number(e.target.value) })}
                />
              </label>
            </div>
          </>
        )}
        {tab === 'look' && settings && (
          <>
            <h3>Accent colour</h3>
            <div className="accent-row">
              {(['green', 'violet', 'blue', 'amber', 'coral'] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  className={settings.accent === a ? 'on' : ''}
                  aria-label={`Use ${a} accent`}
                  aria-pressed={settings.accent === a}
                  style={{
                    background:
                      a === 'green' ? '#286745' : a === 'violet' ? '#7354b5' : a === 'blue' ? '#2f6f9e' : a === 'amber' ? '#a9741f' : '#b0563f',
                  }}
                  onClick={() => setSettings((st) => ({ ...st, accent: a }))}
                />
              ))}
            </div>
            <div className="module-list">
              <label>
                Reduce motion
                <input
                  type="checkbox"
                  checked={settings.reduceMotion}
                  onChange={(e) => setSettings((st) => ({ ...st, reduceMotion: e.target.checked }))}
                />
              </label>
              <label>
                Text size
                <select
                  value={String(settings.fontScale)}
                  onChange={(e) => setSettings((st) => ({ ...st, fontScale: Number(e.target.value) }))}
                >
                  <option value="0.9">Compact</option>
                  <option value="1">Default</option>
                  <option value="1.15">Large</option>
                </select>
              </label>
              {(
                [
                  ['knowledge', 'Knowledge vault'],
                  ['study', 'Study'],
                  ['sleep', 'Sleep'],
                  ['skin', 'Skin journal'],
                  ['recovery', 'Private recovery'],
                  ['wearables', 'Devices'],
                  ['schedule', 'Plan views'],
                  ['plan', 'Yearly plan'],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    type="checkbox"
                    checked={settings.modules[key] !== false}
                    onChange={(e) =>
                      setSettings((st) => ({ ...st, modules: { ...st.modules, [key]: e.target.checked } }))
                    }
                  />
                </label>
              ))}
            </div>
            <p className="hint small">
              Hidden modules disappear from All tools. Your records are never deleted by hiding a module.
            </p>
          </>
        )}
        {tab === 'data' && (
          <>
            <div className="callout">
              <LockKeyhole size={21} />
              <p>
                This {sample ? 'sample space' : 'journal'} is stored locally. Clearing app or browser data
                removes it. A backup includes readable health, nutrition, financial, phone and planning
                records. Keep it somewhere private. Private check-ins stay separate and are excluded.
              </p>
            </div>
            <div className="settings-links">
              <SettingLink
                icon={Database}
                title={sample ? 'Sample space' : 'My journal'}
                detail={
                  data.tasks.length +
                  ' tasks, ' +
                  Object.keys(data.health).length +
                  ' health logs, ' +
                  Object.keys(data.usage).length +
                  ' phone logs'
                }
                onClick={() => setTab('profile')}
              />
              <SettingLink
                icon={Download}
                title="Save a backup"
                detail="Export this space as a JSON file."
                onClick={() => {
                  try {
                    exportBackup(data)
                  } catch {
                    showError('Couldn’t start the download. Check device storage.')
                  }
                }}
              />
              <SettingLink
                icon={Upload}
                title="Restore from backup"
                detail="Review the backup before replacing this space."
                onClick={() => upload.current?.click()}
              />
              <input hidden type="file" ref={upload} accept=".json,application/json" onChange={importFile} />
              <SettingLink
                icon={Trash2}
                title="Erase all Daybloom data"
                onClick={() => open({ kind: 'reset' })}
                danger
              />
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {tab !== 'data' && (
          <div className="form-footer">
            {tab === 'goals' ? (
              <Button tone="text" onClick={() => setGoals(defaultGoals)}>
                Use defaults
              </Button>
            ) : (
              <Button tone="text" onClick={close}>
                Cancel
              </Button>
            )}
            <Button type="submit">Save settings</Button>
          </div>
        )}
      </form>
    </Sheet>
  )
}
export function RestoreSheet({ records }: { records: Data }) {
  const { close, sample, changeSpace, toast } = useApp()
  return (
    <Sheet title="Restore this backup?">
      <div className="form">
        <p className="subtle">
          This will replace your {sample ? 'sample space' : 'journal'} on this device, including the current
          focus timer. Reminders will be off until you enable them again.
        </p>
        <strong>
          {records.tasks.length} tasks · {Object.keys(records.health).length} check-ins ·{' '}
          {Object.keys(records.usage).length} usage logs · {records.diet.entries.length} food entries ·{' '}
          {records.ledger.entries.length} Tally entries · {records.growth.habits.length} habits
        </strong>
        <div className="form-footer">
          <Button tone="text" onClick={close}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              changeSpace(sample, records)
              toast('Backup restored')
            }}
          >
            Restore backup
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
export function EraseSheet() {
  const { reset, close } = useApp()
  return (
    <Sheet title="Erase all Daybloom data?">
      <div className="form">
        <p className="subtle">
          This deletes your journal and sample space on this device, including health, food and phone logs,
          Tally, plans, tasks, private check-ins, settings and feedback. It can’t be undone.
        </p>
        {device && (
          <p className="subtle">
            This won’t change Android permissions. You can also revoke Usage Access
            {healthSupported ? ' and Health Connect access' : ''} in Android settings.
          </p>
        )}
        <div className="form-footer">
          <Button tone="text" onClick={close}>
            Cancel
          </Button>
          <Button tone="danger" onClick={reset}>
            Erase everything
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
export function AccessSheet() {
  const { status, sample, open, close, changeSpace } = useApp()
  const connected = status === 'connected'
  return (
    <Sheet title="Phone tracking">
      <div className="form about">
        <SymbolTile icon={Smartphone} tone="green" size={27} />
        {sample ? (
          <>
            <h3>You’re viewing a sample day</h3>
            <p>
              Alex’s activity is an example. Start your own journal to log real screen time
              {device ? ' or connect Android' : ''}. Sample entries stay separate.
            </p>
            <Button onClick={() => (hasJournal() ? changeSpace(false) : open({ kind: 'start' }))}>
              {hasJournal() ? 'Return to my journal' : 'Start my journal'}
              <ArrowRight size={16} />
            </Button>
          </>
        ) : device ? (
          <>
            <h3>{connected ? 'Android Usage Access is on' : 'Track phone time with Android'}</h3>
            <p>
              Usage Access lets Daybloom read which apps you use, when you use them, and when you unlock your
              screen. It doesn’t read messages or what you type.
            </p>
            <p>
              The app estimates foreground time from recent Android events when it opens. Results can differ
              from Digital Wellbeing. Android keeps events for a few days, so open Daybloom regularly.
            </p>
            <p>
              Device readings replace manual entries for days with recorded activity. You can turn access off
              in Android settings at any time.
            </p>
            {!connected && (
              <div className="callout">
                <Settings2 size={20} />
                <p>Choose Daybloom in Usage Access, turn on “Permit usage access”, then come back here.</p>
              </div>
            )}
            <Button
              onClick={() => {
                device?.settings()
                close()
              }}
            >
              {connected ? 'Manage Usage Access' : 'Open Usage Access'}
              <ArrowRight size={17} />
            </Button>
            <Button tone="text" onClick={close}>
              {connected ? 'Done' : 'Use manual entry for now'}
            </Button>
          </>
        ) : (
          <>
            <h3>Log totals from Digital Wellbeing</h3>
            <p>
              Web browsers can’t read which apps you use. On Android, open Settings → Digital Wellbeing, then
              enter the screen time and app totals here. Automatic tracking is available in the Daybloom
              Android app.
            </p>
            <Button onClick={() => open({ kind: 'usage' })}>Log screen time</Button>
          </>
        )}
        <div className="privacy-foot">
          <ShieldCheck size={17} /> Your activity stays on this device.
        </div>
      </div>
    </Sheet>
  )
}

// In-app legal notices. GymMane's ADDITIONAL_TERMS requires the notice
// "Based on GymMane by InlitX" to appear in a visible legal screen; the same
// sheet lists every upstream project, its licence and the data sources.
export function LegalSheet() {
  const { close } = useApp()
  return (
    <Sheet title="Legal notices & credits">
      <div className="form about legal-notices">
        <h3>Daybloom</h3>
        <p>
          Daybloom is free software distributed under the GNU General Public Licence, version 3 only. The complete
          corresponding source is the repository that built this app. No paid service, analytics or remote account is
          used; your records stay on this device.
        </p>
        <h3>Based on GymMane by InlitX</h3>
        <p>
          The nutrition, portion and macro handling in Daybloom is <strong>Based on GymMane by InlitX</strong> (GPL-3.0-only,
          pinned revision 49eb6b75). Gym-specific programmes, workout generators and body-art features were not used.
        </p>
        <h3>Based on Streak by InlitX</h3>
        <p>
          The flexible habit schedules, rest days, pauses, goal history and streak statistics in Daybloom are{' '}
          <strong>Based on Streak by InlitX</strong> (GPL-3.0-only, with additional terms, pinned revision d56a9792). Daybloom
          is an independent TypeScript implementation; no Dart source was copied.
        </p>
        <h3>Further upstream projects</h3>
        <ul>
          <li>
            <strong>Based on Tiqo</strong> by Tiqotiqo — GPL-3.0-only (pinned revision 96a1ae6e). The calendar interchange
            (ICS import and export) and the note Markdown model are source-level ports adapted to TypeScript. Quick-add
            tokens, subtasks, dependencies, quadrants, note links and spaced-repetition cards follow Tiqo’s behaviour.
          </li>
          <li>
            <strong>curbox-android</strong> by curbox-app — GPL-3.0-only. Studied for digital-wellbeing behaviour; no source
            copied.
          </li>
        </ul>
        <h3>Data and assets</h3>
        <ul>
          <li>FoodData Central, USDA Agricultural Research Service (public domain, CC0).</li>
          <li>Illustrations and app icons are original Daybloom artwork.</li>
          <li>DM Sans and Plus Jakarta Sans, SIL Open Font Licence 1.1.</li>
          <li>React, React DOM and Lucide icons, MIT Licence.</li>
        </ul>
        <p className="hint small">
          Full attribution, licence texts and the complete inventory are in docs/THIRD_PARTY_NOTICES.md and
          docs/SOURCE_AUDIT.md in the corresponding source. No diagnostic claim is made anywhere in this app.
        </p>
        <div className="form-footer">
          <Button onClick={close}>Done</Button>
        </div>
      </div>
    </Sheet>
  )
}
