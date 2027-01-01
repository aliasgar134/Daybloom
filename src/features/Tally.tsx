import { useState, type FormEvent } from 'react'
import { Download } from 'lucide-react'
import { transactionsCSV } from '../lib/money.ts'
import { exportLedger } from '../lib/device.ts'
import {
  ArrowDownLeft,
  BookOpen,
  Bus,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  Coffee,
  Gamepad2,
  HeartPulse,
  House,
  ListPlus,
  Pencil,
  PiggyBank,
  Plus,
  ReceiptText,
  Search,
  Settings2,
  ShoppingBag,
  Target,
  Ticket,
  Wallet,
  X,
} from 'lucide-react'
import { useApp, type Panel } from '../lib/context.tsx'
import {
  Button,
  CardTitle,
  DeleteControl,
  DropSelect,
  Empty,
  IconButton,
  LinkButton,
  Progress,
  Segments,
  Sheet,
  SymbolTile,
} from '../components/common.tsx'
import { newId } from '../lib/model.ts'
import { formatDate, labelDay, offset } from '../lib/dates.ts'
import {
  balance,
  canTransact,
  daysToSave,
  decimal,
  incomeKinds,
  minor,
  money,
  monthBudget,
  paymentMethods,
  periodKey,
  periodTitle,
  shiftPeriod,
  spendKinds,
  statement,
  type Currency,
  type EntryKind,
  type MoneyEntry,
  type Period,
  type SavingGoal,
} from '../lib/money.ts'

const categoryIcons = {
  Food: Coffee,
  Travel: Bus,
  Games: Gamepad2,
  Shopping: ShoppingBag,
  Bills: ReceiptText,
  Health: HeartPulse,
  Study: BookOpen,
  Entertainment: Ticket,
  Home: House,
  Other: Wallet,
}
const periods = [
  ['day', 'Day'],
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
] as const
const labels = { expense: 'Expense', income: 'Income', saving: 'Deposit', withdrawal: 'Withdrawal' }
const currencies = [
  ['INR', '₹ · Indian rupees'],
  ['USD', '$ · US dollars'],
  ['EUR', '€ · Euros'],
  ['GBP', '£ · British pounds'],
  ['PKR', 'Rs · Pakistani rupees'],
] as const
type Filter = 'All' | 'Expenses' | 'Income' | 'Savings' | 'Games'
function useMoney() {
  const { data } = useApp()
  const ledger = data.ledger
  return { ledger, fmt: (n: number) => money(n, ledger.currency) }
}
export function TallyPage() {
  const { today, open, sample, toast } = useApp()
  const [exporting, chooseExport] = useState(false)
  const { ledger, fmt } = useMoney()
  const [period, setPeriod] = useState<Period>('month')
  const [picked, setPicked] = useState('')
  const stamp = picked || today
  const { spent, income, saved, net, entries, categories, months } = statement(ledger, stamp, period)
  const prev = statement(ledger, shiftPeriod(stamp, period, -1), period)
  const [filter, setFilter] = useState<Filter>('All')
  const [query, search] = useState('')
  const key = periodKey(stamp, period)
  const current = key === periodKey(today, period)
  const [hide, setHide] = useState(false)
  const budget = monthBudget(ledger, today)
  const pending = ledger.entries
    .filter((t) => t.review && t.kind === 'expense')
    .sort((a, b) => b.day.localeCompare(a.day))
  const title = (t: MoneyEntry) =>
    t.goalId ? ledger.goals.find((g) => g.id === t.goalId)?.title || 'Savings' : t.category
  const shown = entries.filter((t) => {
    if (
      (filter === 'Expenses' && t.kind !== 'expense') ||
      (filter === 'Income' && t.kind !== 'income') ||
      (filter === 'Savings' && !t.goalId) ||
      (filter === 'Games' && t.category !== 'Games')
    )
      return false
    return (t.note + ' ' + title(t) + ' ' + t.method + ' ' + t.category)
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  })
  const most = Math.max(...months.map((m) => m.amount), 1)
  function download(rows: MoneyEntry[]) {
    try {
      exportLedger(transactionsCSV(ledger, rows))
      chooseExport(false)
    } catch {
      toast('Couldn’t save your Tally file. Check your storage.')
    }
  }
  const setPeriodView = (next: Period) => {
    setPeriod(next)
    setPicked('')
    setFilter('All')
    search('')
  }
  const add = () =>
    open({
      kind: 'transaction',
      day: current ? today : stamp,
      category: filter === 'Games' ? 'Games' : undefined,
    })
  return (
    <div className="page tally">
      <header className="page-head">
        <div>
          <h1>Tally</h1>
          <p>{sample ? 'Sample spending in ' + ledger.currency : 'Your money · ' + ledger.currency}</p>
        </div>
        <div className="actions">
          <IconButton label="Edit budgets" className="outlined" onClick={() => open({ kind: 'budget' })}>
            <Settings2 size={20} />
          </IconButton>
          <Button onClick={add}>
            <Plus size={17} />
            Add entry
          </Button>
        </div>
      </header>
      <div className="toolbar spread tally-toolbar">
        <div className="date-switch">
          <IconButton
            label="Previous period"
            disabled={key <= periodKey('2000-01-01', period)}
            onClick={() => {
              const date = shiftPeriod(stamp, period, -1)
              setPicked(date < '2000-01-01' ? '2000-01-01' : date)
            }}
          >
            <ChevronLeft size={18} />
          </IconButton>
          <label className="date-select">
            <span>{periodTitle(stamp, period)}</span>
            <input
              type="date"
              min="2000-01-01"
              max={today}
              aria-label="Choose period date"
              value={stamp}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid) setPicked(e.target.value)
              }}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker?.()
                } catch {
                  /* browser handles picker */
                }
              }}
            />
          </label>
          <IconButton
            label="Next period"
            disabled={current}
            onClick={() => {
              const next = shiftPeriod(stamp, period, 1)
              setPicked(periodKey(next, period) === periodKey(today, period) ? '' : next)
            }}
          >
            <ChevronRight size={18} />
          </IconButton>
        </div>
        <Segments values={periods} value={period} onChange={setPeriodView} label="Spending period" />
      </div>
      <div className="page-grid">
        <div className="stack">
          <section className="card tally-total">
            <div className="spread">
              <span className="with-icon">
                <Wallet size={19} />
                Spent this {period}
              </span>
              {!current ? (
                <LinkButton arrow={false} onClick={() => setPicked('')}>
                  Current {period}
                </LinkButton>
              ) : (
                <span>
                  {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
                </span>
              )}
            </div>
            <strong className="money-total">{fmt(spent)}</strong>
            {prev.entries.length > 0 && (
              <p>
                {prev.spent === spent
                  ? 'Same spending as'
                  : fmt(Math.abs(spent - prev.spent)) +
                    (spent < prev.spent ? ' less than' : ' more than')}{' '}
                the previous {period}
              </p>
            )}
            <div className="tally-metrics">
              {[
                ['Income', income],
                ['Net savings', saved],
                ['Income − spent', net],
              ].map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{fmt(Number(value))}</strong>
                </div>
              ))}
            </div>
          </section>
          {period === 'year' && (
            <section className="card info-card">
              <CardTitle icon={CalendarDays} tone="green" title="Month by month" />
              <div className="month-bars">
                {months.map((m) => (
                  <button
                    key={m.month}
                    disabled={m.month > today.slice(0, 7)}
                    aria-label={m.label + ' · ' + fmt(m.amount)}
                    title={m.label + ' · ' + fmt(m.amount)}
                    onClick={() => {
                      setPeriod('month')
                      setPicked(m.month + '-01')
                    }}
                  >
                    <span style={{ height: Math.max(3, (100 * m.amount) / most) + '%' }} />
                    <small>{m.label}</small>
                  </button>
                ))}
              </div>
              <p className="hint">Choose a month to see its entries.</p>
            </section>
          )}
          {categories.length > 0 && (
            <section className="card info-card">
              <CardTitle icon={ReceiptText} title="Where it went" tone="orange" />
              <div className="category-lines">
                {categories.map(([category, value]) => {
                  const Icon = categoryIcons[category]
                  return (
                    <button
                      key={category}
                      onClick={() => {
                        setFilter('Expenses')
                        search(category)
                        document.getElementById('transactions')?.scrollIntoView({ block: 'start' })
                      }}
                    >
                      <Icon size={19} />
                      <div>
                        <div className="spread">
                          <span>
                            {category} · {Math.round((value * 100) / spent)}%
                          </span>
                          <strong>{fmt(value)}</strong>
                        </div>
                        <Progress
                          value={value}
                          total={spent}
                          tone={category === 'Games' ? 'purple' : 'green'}
                        />
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>
          )}
          {pending.length > 0 && (
            <section className="card info-card review-expenses">
              <CardTitle
                icon={ReceiptText}
                tone="orange"
                title="To review"
                aside={<span className="hint">All dates</span>}
              />
              <p className="subtle">
                {pending.length} {pending.length === 1 ? 'purchase' : 'purchases'} ·{' '}
                {fmt(pending.reduce((total, t) => total + t.amount, 0))}. Check the receipt, who paid and what
                to do next. Open a purchase to mark it reviewed.
              </p>
              {pending.map((t) => (
                <button
                  className="list-line"
                  key={t.id}
                  onClick={() => open({ kind: 'transaction', item: t })}
                >
                  <span>
                    <strong>{t.note || title(t)}</strong>
                    <small>
                      {formatDate(t.day, { month: 'short', day: 'numeric', year: 'numeric' })} · {t.method}
                    </small>
                  </span>
                  <strong>{fmt(t.amount)}</strong>
                  <ChevronRight size={15} />
                </button>
              ))}
              <div className="row-actions-inline">
                <LinkButton
                  arrow={false}
                  onClick={() =>
                    open({
                      kind: 'task',
                      task: {
                        title: 'Review recent purchases',
                        day: today,
                        duration: 10,
                        category: 'Personal',
                      },
                    })
                  }
                >
                  Plan a review
                </LinkButton>
              </div>
            </section>
          )}
          <section className="card info-card transactions" id="transactions">
            <CardTitle
              title="Entries"
              icon={ListPlus}
              tone="green"
              aside={
                <DropSelect
                  label="Filter entries"
                  value={filter}
                  change={setFilter}
                  options={[
                    ['All', 'All entries'],
                    ['Expenses', 'Expenses'],
                    ['Income', 'Income'],
                    ['Savings', 'Savings'],
                    ['Games', 'Games'],
                  ]}
                />
              }
            />
            <label className="search">
              <Search size={17} />
              <input
                placeholder="Search notes, categories or accounts"
                aria-label="Search entries"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {query && (
                <IconButton label="Clear entry search" onClick={() => search('')}>
                  <X size={16} />
                </IconButton>
              )}
            </label>
            {shown.length ? (
              shown.map((t) => {
                const isExpense = t.kind === 'expense',
                  isIncome = t.kind === 'income'
                const Icon = t.goalId
                  ? PiggyBank
                  : isExpense
                    ? categoryIcons[t.category as keyof typeof categoryIcons]
                    : ArrowDownLeft
                return (
                  <button
                    className="list-line"
                    key={t.id}
                    onClick={() => open({ kind: 'transaction', item: t })}
                  >
                    <SymbolTile
                      icon={Icon}
                      size={18}
                      tone={isExpense ? 'orange' : isIncome ? 'green' : 'purple'}
                    />
                    <span>
                      <strong>{t.note || title(t)}</strong>
                      <small>
                        {labelDay(t.day, today, false)} ·{' '}
                        {t.goalId ? labels[t.kind] + ' · ' + title(t) : t.category} · {t.method}
                      </small>
                    </span>
                    <strong className={isIncome ? 'positive' : ''}>
                      {isExpense || t.kind === 'withdrawal' ? '−' : '+'}
                      {fmt(t.amount)}
                    </strong>
                    <ChevronRight size={15} />
                  </button>
                )
              })
            ) : (
              <Empty
                icon={Wallet}
                title={entries.length ? 'No matching entries' : 'No entries for this ' + period}
                body={
                  entries.length
                    ? 'Change the filter or search.'
                    : 'Add a purchase, income or savings deposit.'
                }
              >
                <Button tone="soft" onClick={add}>
                  <Plus size={16} />
                  New entry
                </Button>
              </Empty>
            )}
            {ledger.entries.length > 0 && (
              <div className="csv-export">
                <LinkButton arrow={false} onClick={() => chooseExport((v) => !v)}>
                  <Download size={16} />
                  Export spreadsheet
                </LinkButton>
                {exporting && (
                  <>
                    <p className="hint">
                      CSV files contain readable amounts and notes. Save the file somewhere private.
                    </p>
                    <div className="row-actions-inline">
                      <Button
                        tone="soft"
                        className="small"
                        disabled={!shown.length}
                        onClick={() => download(shown)}
                      >
                        Shown ({shown.length})
                      </Button>
                      <Button tone="outline" className="small" onClick={() => download(ledger.entries)}>
                        All dates ({ledger.entries.length})
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>
        </div>
        <div className="stack">
          <section className="card info-card">
            <CardTitle
              icon={Target}
              tone="purple"
              title={formatDate(today, { month: 'long' }) + ' budgets'}
              aside={
                <LinkButton arrow={false} onClick={() => open({ kind: 'budget' })}>
                  Edit
                </LinkButton>
              }
            />
            <div className="budget-grid">
              {[
                { title: 'All expenses', value: budget.spent, cap: ledger.budget },
                { title: 'Games', value: budget.games, cap: ledger.games },
              ].map(({ title, value, cap }) => (
                <div key={title}>
                  <div className="spread">
                    <strong>{title}</strong>
                    <span>
                      {fmt(value)} {cap == null ? 'spent' : ' / ' + fmt(cap)}
                    </span>
                  </div>
                  {cap == null ? (
                    <LinkButton arrow={false} onClick={() => open({ kind: 'budget' })}>
                      Set a limit
                    </LinkButton>
                  ) : (
                    <>
                      <Progress total={cap} value={value} tone={value > cap ? 'orange' : 'green'} />
                      <small className="hint">
                        {fmt(Math.abs(cap - value))} {value > cap ? 'over budget' : 'left'}
                      </small>
                    </>
                  )}
                </div>
              ))}
            </div>
            {budget.daily != null && (
              <p className="fine-note">
                {fmt(budget.daily)} per day if you spread what’s left over {budget.days}{' '}
                {budget.days === 1 ? 'day' : 'days'}, including today.
              </p>
            )}
          </section>
          <section className="card info-card">
            <CardTitle
              icon={PiggyBank}
              tone="green"
              title="Savings & wishes"
              aside={
                <IconButton
                  label="New savings goal"
                  className="outlined"
                  onClick={() => open({ kind: 'savings' })}
                >
                  <Plus size={18} />
                </IconButton>
              }
            />
            {ledger.goals.length ? (
              ledger.goals.map((g) => <GoalCard key={g.id} goal={g} />)
            ) : (
              <Empty
                icon={PiggyBank}
                title="What are you saving for?"
                body="Name something you want, set a target and track what you put aside."
              >
                <Button tone="soft" onClick={() => open({ kind: 'savings' })}>
                  Add a goal
                </Button>
              </Empty>
            )}
          </section>
          <section className="card info-card">
            <CardTitle icon={Gamepad2} title="Before a game purchase" tone="purple" />
            <p className="subtle">
              If you’re using shared money, ask first. Put the item on your wish list and give yourself a day
              to decide.
            </p>
            <div className="row-actions-inline">
              <LinkButton arrow={false} onClick={() => open({ kind: 'savings' })}>
                Add a wish
              </LinkButton>
              <LinkButton
                arrow={false}
                onClick={() =>
                  open({
                    kind: 'task',
                    task: {
                      title: 'Review the game purchase before paying',
                      day: offset(today, 1),
                      duration: 5,
                      category: 'Personal',
                    },
                  })
                }
              >
                Remind me tomorrow
              </LinkButton>
            </div>
            <button className="fine-toggle" onClick={() => setHide(!hide)} aria-expanded={hide}>
              Already spent more than planned?
            </button>
            {hide && (
              <div className="fine-note">
                Check receipts, cancel unwanted subscriptions and turn on purchase verification. If you used
                someone else’s money, talk to them about it.{' '}
                <LinkButton
                  arrow={false}
                  onClick={() => open({ kind: 'transaction', category: 'Games', review: true })}
                >
                  Record a Games expense
                </LinkButton>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

function GoalCard({ goal }: { goal: SavingGoal }) {
  const { today, open } = useApp()
  const { ledger, fmt } = useMoney()
  const saved = balance(ledger, goal.id),
    left = Math.max(0, goal.target - saved)
  const days = daysToSave(today, goal.date)
  return (
    <div className="saving-goal">
      <div className="spread">
        <h3>{goal.title}</h3>
        <IconButton label={'Edit goal ' + goal.title} onClick={() => open({ kind: 'savings', goal })}>
          <Pencil size={17} />
        </IconButton>
      </div>
      <div className="spread">
        <span>
          {fmt(saved)} of {fmt(goal.target)}
        </span>
        <strong>{goal.done ? 'Completed' : left === 0 ? 'Reached' : fmt(left) + ' left'}</strong>
      </div>
      <Progress value={saved} total={goal.target} />
      {!goal.done && goal.date && (
        <p className="hint">
          {days && left
            ? fmt(Math.ceil(left / days)) + ' per day until '
            : days
              ? 'Target date · '
              : 'Target date passed · '}
          {formatDate(goal.date, { month: 'short', day: 'numeric', year: 'numeric' })}
        </p>
      )}
      {goal.note && <p className="subtle">{goal.note}</p>}
      <div className="row-actions-inline">
        {!goal.done && (
          <Button
            className="small"
            tone="soft"
            onClick={() => open({ kind: 'transaction', goalId: goal.id })}
          >
            <CirclePlus size={16} />
            Add savings
          </Button>
        )}
        <LinkButton
          arrow={false}
          onClick={() =>
            open({
              kind: 'task',
              task: {
                title: goal.done ? 'Review ' + goal.title : 'Set money aside for ' + goal.title,
                category: 'Personal',
                duration: 5,
                day: today,
                notes: goal.note,
              },
            })
          }
        >
          Make a task
        </LinkButton>
      </div>
    </div>
  )
}

export function TransactionSheet({
  item,
  day,
  goalId,
  amount,
  category,
  entryKind,
  source,
  review,
}: Extract<Panel, { kind: 'transaction' }>) {
  const { today, update, toast, close, open } = useApp()
  const { ledger, fmt } = useMoney()
  const [id] = useState(() => item?.id || newId())
  const [kind, choose] = useState<EntryKind>(item?.kind || entryKind || (goalId ? 'saving' : 'expense'))
  const [value, setValue] = useState(decimal(item?.amount ?? amount))
  const [date, setDay] = useState(item?.day || day || today)
  const [spend, setSpend] = useState<MoneyEntry['category']>(
    item?.kind === 'expense' ? item.category : category || 'Food',
  )
  const [income, setIncome] = useState<MoneyEntry['category']>(
    item?.kind === 'income' ? item.category : source || 'Allowance',
  )
  const [goal, setGoal] = useState(
    item?.goalId || goalId || ledger.goals.find((g) => !g.done)?.id || ledger.goals[0]?.id || '',
  )
  const [method, setMethod] = useState<MoneyEntry['method']>(item?.method || 'UPI')
  const [note, setNote] = useState(item?.note || '')
  const [needsReview, mark] = useState(item?.review ?? review ?? false)
  const [error, err] = useState('')
  const entryAmount = minor(value)
  const isGoal = kind === 'saving' || kind === 'withdrawal'
  const month = statement(
    { ...ledger, entries: ledger.entries.filter((e) => e.id !== id) },
    date || today,
    'month',
  )
  const over =
    kind === 'expense' && spend === 'Games' && ledger.games != null
      ? (month.byCategory.Games || 0) + (entryAmount || 0) - ledger.games
      : 0
  function persist(entry?: MoneyEntry) {
    if (!canTransact(ledger, entry, id))
      return err(
        'This change would leave a goal with a negative balance. Check the amount and dates of your withdrawals.',
      )
    const apply = (replacement?: MoneyEntry) =>
      update((d) => {
        const entries = d.ledger.entries.filter((e) => e.id !== id)
        if (replacement) entries.unshift(replacement)
        return { ...d, ledger: { ...d.ledger, entries } }
      })
    apply(entry)
    close()
    toast(!entry ? 'Entry deleted' : item ? 'Entry updated' : labels[kind] + ' recorded', () => apply(item))
  }
  function save(e: FormEvent) {
    e.preventDefault()
    if (!entryAmount) return err('Enter an amount above zero with up to two decimal places.')
    if (isGoal && !ledger.goals.some((g) => g.id === goal)) return err('Choose a savings goal first.')
    persist({
      id,
      kind,
      note: note.trim(),
      day: date,
      method,
      amount: entryAmount,
      goalId: isGoal ? goal : undefined,
      category: isGoal ? 'Savings' : kind === 'expense' ? spend : income,
      ...(kind === 'expense' && needsReview ? { review: true } : {}),
    })
  }
  return (
    <Sheet title={item ? 'Edit entry' : 'Add an entry'}>
      <form className="form" onSubmit={save}>
        <Segments
          label="Entry type"
          values={[
            ['expense', 'Expense'],
            ['income', 'Income'],
            ['saving', 'Save'],
            ['withdrawal', 'Withdraw'],
          ]}
          value={kind}
          onChange={(v) => {
            choose(v)
            err('')
          }}
        />
        <label>
          Amount ({ledger.currency})
          <input
            required
            inputMode="decimal"
            maxLength={18}
            placeholder="0.00"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {isGoal ? (
          <>
            {ledger.goals.length ? (
              <label>
                Savings goal
                <select value={goal} onChange={(e) => setGoal(e.target.value)}>
                  {ledger.goals.map((g) => (
                    <option value={g.id} key={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <Button tone="soft" onClick={() => open({ kind: 'savings' })}>
                Create a savings goal first
              </Button>
            )}
            <p className="hint">
              Transfers change your savings balance. Record purchases separately as expenses.
            </p>
          </>
        ) : (
          <label>
            {kind === 'expense' ? 'Category' : 'Source'}
            <select
              value={kind === 'expense' ? spend : income}
              onChange={(e) =>
                (kind === 'expense' ? setSpend : setIncome)(e.target.value as MoneyEntry['category'])
              }
            >
              {(kind === 'expense' ? spendKinds : incomeKinds).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
        <div className="columns">
          <label>
            Date
            <input
              type="date"
              required
              value={date}
              max={today}
              min="2000-01-01"
              onChange={(e) => setDay(e.target.value)}
            />
          </label>
          <label>
            Method
            <select value={method} onChange={(e) => setMethod(e.target.value as MoneyEntry['method'])}>
              {paymentMethods.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Note <small className="hint">(optional)</small>
          <input
            maxLength={400}
            placeholder={kind === 'expense' ? 'What did you buy?' : 'Add details'}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        {kind === 'expense' && (
          <div>
            <label className="notify-line">
              <input type="checkbox" checked={needsReview} onChange={(e) => mark(e.target.checked)} />
              Needs review
            </label>
            <p className="hint review-hint">
              {item?.review
                ? 'Untick this and save to mark the purchase reviewed.'
                : 'Keep this purchase on a separate list until you have checked it.'}
            </p>
          </div>
        )}
        {over > 0 && (
          <p className="fine-note">
            This puts Games {fmt(over)} over your monthly limit. You can still record what happened.
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="form-footer">
          {item ? (
            <DeleteControl onDelete={() => persist()} />
          ) : (
            <Button tone="text" onClick={close}>
              Cancel
            </Button>
          )}
          <Button type="submit" disabled={isGoal && !goal}>
            {item ? 'Save changes' : 'Save entry'}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}

export function SavingsSheet({
  goal,
  initial,
  suggested,
}: {
  goal?: SavingGoal
  initial?: number
  suggested?: string
}) {
  const { today, close, update, toast } = useApp()
  const { ledger, fmt } = useMoney()
  const [title, name] = useState(goal?.title || suggested || '')
  const [target, amount] = useState(decimal(goal?.target ?? initial))
  const [date, when] = useState(goal?.date || '')
  const [note, write] = useState(goal?.note || '')
  const [done, setDone] = useState(goal?.done || false)
  const [error, err] = useState('')
  const value = minor(target)
  const days = daysToSave(today, date)
  const current = goal ? balance(ledger, goal.id) : 0
  const hasRecords = goal && ledger.entries.some((t) => t.goalId === goal.id)
  function save(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || !value) return err('Add a name and a positive target amount.')
    const next = {
      id: goal?.id || newId(),
      title: title.trim(),
      target: value,
      note: note.trim(),
      date,
      done,
    }
    update((d) => ({
      ...d,
      ledger: {
        ...d.ledger,
        goals: goal ? d.ledger.goals.map((g) => (g.id === goal.id ? next : g)) : [next, ...d.ledger.goals],
      },
    }))
    close()
    toast(goal ? 'Goal updated' : 'Savings goal added')
  }
  return (
    <Sheet title={goal ? 'Edit savings goal' : 'New savings goal'}>
      <form className="form" onSubmit={save}>
        <label>
          What are you saving for?
          <input
            maxLength={100}
            required
            value={title}
            onChange={(e) => name(e.target.value)}
            placeholder="A laptop, a trip, a safety fund…"
          />
        </label>
        <label>
          Target amount ({ledger.currency})
          <input
            required
            maxLength={18}
            inputMode="decimal"
            placeholder="0.00"
            value={target}
            onChange={(e) => amount(e.target.value)}
          />
        </label>
        <label>
          Target date <small className="hint">(optional)</small>
          <input
            type="date"
            min={goal ? '2000-01-01' : today}
            max="2099-12-31"
            value={date}
            onChange={(e) => when(e.target.value)}
          />
        </label>
        {days > 0 && value != null && value > current && (
          <p className="fine-note">
            Set aside {fmt(Math.ceil((value - current) / days))} a day over the next {days}{' '}
            {days === 1 ? 'day' : 'days'}, including today.
          </p>
        )}
        <label>
          Why this matters <small className="hint">(optional)</small>
          <textarea maxLength={400} rows={2} value={note} onChange={(e) => write(e.target.value)} />
        </label>
        {goal && (
          <label className="notify-line">
            <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} />
            Mark as completed
          </label>
        )}
        {hasRecords && (
          <p className="hint">
            This goal has transactions. To keep your totals accurate, delete its entries first or mark it
            complete.
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-footer">
          {goal && !hasRecords ? (
            <DeleteControl
              onDelete={() => {
                update((d) => ({
                  ...d,
                  ledger: { ...d.ledger, goals: d.ledger.goals.filter((g) => g.id !== goal.id) },
                }))
                close()
                toast('Goal deleted')
              }}
            />
          ) : (
            <Button tone="text" onClick={close}>
              Cancel
            </Button>
          )}
          <Button type="submit">Save goal</Button>
        </div>
      </form>
    </Sheet>
  )
}
export function BudgetSheet() {
  const { close, toast, update } = useApp()
  const { ledger } = useMoney()
  const [limit, setLimit] = useState(decimal(ledger.budget))
  const [cap, setCap] = useState(decimal(ledger.games))
  const [currency, setCurrency] = useState(ledger.currency)
  const [error, err] = useState('')
  const locked = !!(ledger.entries.length || ledger.goals.length || ledger.budget || ledger.games != null)
  function save(e: FormEvent) {
    e.preventDefault()
    const budget = limit.trim() ? minor(limit) : undefined
    const games = cap.trim() ? minor(cap) : undefined
    if (budget === null || budget === 0 || games === null)
      return err('Enter a positive monthly budget. The Games limit can be zero.')
    if (games != null && budget != null && games > budget)
      return err('Your Games limit can’t be larger than your full monthly budget.')
    update((d) => ({ ...d, ledger: { ...d.ledger, currency, budget, games } }))
    close()
    toast('Monthly budgets saved')
  }
  return (
    <Sheet title="Monthly budgets">
      <form className="form" onSubmit={save}>
        <p className="subtle">
          Limits reset each calendar month. Tally tracks entries you record and cannot block payments.
        </p>
        <label>
          Currency
          <select
            value={currency}
            disabled={locked}
            onChange={(e) => setCurrency(e.target.value as Currency)}
          >
            {currencies.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {locked && (
          <p className="hint">The currency stays fixed while your ledger has entries, goals or budgets.</p>
        )}
        <label>
          Monthly spending limit
          <input
            inputMode="decimal"
            placeholder="No limit"
            maxLength={18}
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
          />
        </label>
        <label>
          Monthly Games limit
          <input
            inputMode="decimal"
            placeholder="No limit"
            maxLength={18}
            value={cap}
            onChange={(e) => setCap(e.target.value)}
          />
        </label>
        <p className="hint">
          Games are part of your overall limit. Enter 0 for a no-spend month, or leave either field blank to
          remove that limit.
        </p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="form-footer">
          <Button tone="text" onClick={close}>
            Cancel
          </Button>
          <Button type="submit">Save budgets</Button>
        </div>
      </form>
    </Sheet>
  )
}
