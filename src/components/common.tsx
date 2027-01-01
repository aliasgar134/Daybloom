import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useApp } from '../lib/context.tsx'
import { formatDate, labelDay, offset } from '../lib/dates.ts'
import { moods } from '../lib/model.ts'

export function Button({
  tone = 'primary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'soft' | 'pale' | 'text' | 'purple' | 'danger' | 'outline'
}) {
  return <button type={type} className={`btn ${tone} ${className}`} {...props} />
}
export function IconButton({
  label,
  children,
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type={type} className={'icon-button ' + className} title={label} aria-label={label} {...props}>
      {children}
    </button>
  )
}
export function SymbolTile({
  icon: Icon,
  tone,
  size = 21,
}: {
  icon: LucideIcon
  tone: string
  size?: number
}) {
  return (
    <span className={'symbol ' + tone}>
      <Icon size={size} strokeWidth={2.1} />
    </span>
  )
}
export function CardTitle({
  icon,
  tone,
  title,
  aside,
  children,
}: {
  icon: LucideIcon
  tone: string
  title: string
  aside?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="card-title">
      <div className="title-inner">
        <SymbolTile icon={icon} tone={tone} />
        <h2>{title}</h2>
        {children}
      </div>
      {aside}
    </div>
  )
}
export function LinkButton({
  children,
  onClick,
  arrow = true,
  className = '',
}: {
  children: ReactNode
  onClick: () => void
  arrow?: boolean
  className?: string
}) {
  return (
    <button type="button" className={'link-button ' + className} onClick={onClick}>
      {children}
      {arrow && <ArrowRight size={16} />}
    </button>
  )
}
export function DropSelect<T extends string>({
  options,
  label,
  value,
  change,
}: {
  options: readonly (readonly [T, string])[]
  label: string
  value: T
  change: (v: T) => void
}) {
  return (
    <label className="drop-select">
      <span>{options.find(([k]) => k === value)?.[1]}</span>
      <ChevronDown size={15} />
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value as T)}>
        {options.map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Empty({
  icon: Icon,
  title,
  body,
  children,
}: {
  icon: LucideIcon
  title: string
  body?: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <Icon size={28} strokeWidth={1.8} />
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {children}
    </div>
  )
}
export function Sheet({
  title,
  children,
  onBack,
  locked = false,
  className = '',
}: {
  title: string
  children: ReactNode
  onBack?: () => void
  locked?: boolean
  className?: string
}) {
  const { close } = useApp()
  const ref = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const down = useRef(false)
  useEffect(() => {
    const dialog = ref.current!
    const prev = document.activeElement
    dialog.showModal()
    titleRef.current?.focus({ preventScroll: true })
    document.body.classList.add('has-modal')
    return () => {
      dialog.close()
      document.body.classList.remove('has-modal')
      if (prev instanceof HTMLElement && prev.isConnected) prev.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      className={'sheet ' + className}
      ref={ref}
      aria-labelledby="sheet-title"
      onPointerDown={(e) => {
        down.current = e.target === ref.current
      }}
      onClick={(e) => {
        if (e.target === ref.current && down.current && !locked) close()
      }}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) close()
      }}
    >
      <div className="sheet-frame">
        <div className="sheet-head">
          {onBack && (
            <IconButton label="Back" onClick={onBack}>
              <ArrowLeft size={20} />
            </IconButton>
          )}
          <h2 id="sheet-title" tabIndex={-1} ref={titleRef}>
            {title}
          </h2>
          {!locked && (
            <IconButton label="Close" onClick={close}>
              <X size={21} />
            </IconButton>
          )}
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function DateSwitch({
  value,
  onChange,
  limit = true,
}: {
  value: string
  onChange: (d: string) => void
  limit?: boolean
}) {
  const { today } = useApp()
  return (
    <div className="date-switch">
      <IconButton
        label="Previous day"
        disabled={value <= '2000-01-01'}
        onClick={() => onChange(offset(value, -1))}
      >
        <ChevronLeft size={18} />
      </IconButton>
      <label className="date-select">
        <span>
          {value === today
            ? 'Today, ' + formatDate(today, { month: 'short', day: 'numeric' })
            : labelDay(value, today)}
        </span>
        <input
          type="date"
          aria-label="Choose date"
          value={value}
          min="2000-01-01"
          max={limit ? today : '2099-12-31'}
          onChange={(e) => {
            if (e.target.value && e.target.validity.valid) onChange(e.target.value)
          }}
          onClick={(e) => {
            if (e.currentTarget.showPicker)
              try {
                e.currentTarget.showPicker()
              } catch {
                /* native picker */
              }
          }}
        />
      </label>
      <IconButton
        label="Next day"
        disabled={limit && value >= today}
        onClick={() => onChange(offset(value, 1))}
      >
        <ChevronRight size={18} />
      </IconButton>
    </div>
  )
}
export function Progress({ value, total, tone = 'green' }: { value: number; total: number; tone?: string }) {
  return (
    <div className={'progress ' + tone} aria-hidden="true">
      <span style={{ width: Math.min(100, (value / Math.max(1, total)) * 100) + '%' }} />
    </div>
  )
}
export function Segments<T extends string>({
  values,
  value,
  onChange,
  label,
}: {
  values: readonly (readonly [T, string])[]
  value: T
  onChange: (t: T) => void
  label: string
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {values.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  )
}
export function Face({ value, size = 28 }: { value: number; size?: number }) {
  const paint = ['#ffc4a6', '#ffe095', '#ffe496', '#ffda62', '#ffd064'][value - 1] || '#eee'
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={moods[value - 1]}>
      <circle cx="16" cy="16" r="15" fill={paint} />
      <g fill="#624421">
        {value === 5 ? (
          <path
            d="M7 14q3-6 6 0m6 0q3-6 6 0"
            fill="none"
            stroke="#624421"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        ) : (
          <>
            <ellipse cx="10.5" cy="13.5" rx="1.6" ry="2.1" />
            <ellipse cx="21.5" cy="13.5" rx="1.6" ry="2.1" />
          </>
        )}
        <path
          d={
            [
              'M10 23 Q16 15 22 23',
              'M11 22 Q16 18 21 22',
              'M12 21 H20',
              'M10 19 Q16 27 22 19',
              'M10 19 Q16 22 22 19 Q16 29 10 19Z',
            ][value - 1]
          }
          fill={value === 5 ? '#624421' : 'none'}
          stroke="#624421"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  )
}
export function TotalTime({ minutes }: { minutes: number }) {
  const hrs = Math.floor(minutes / 60)
  return (
    <span className="total-time">
      {hrs > 0 && (
        <>
          {hrs}
          <span>h</span>
          {minutes % 60 > 0 && ' '}
        </>
      )}
      {(minutes % 60 > 0 || !hrs) && (
        <>
          {minutes % 60}
          <span>m</span>
        </>
      )}
    </span>
  )
}
export function DeleteControl({ onDelete, label = 'Delete' }: { onDelete: () => void; label?: string }) {
  const [confirm, setConfirm] = useState(false)
  return confirm ? (
    <button type="button" className="delete-confirm" onClick={onDelete}>
      <Check size={16} /> Confirm
    </button>
  ) : (
    <button type="button" className="delete-text" onClick={() => setConfirm(true)}>
      {label}
    </button>
  )
}
