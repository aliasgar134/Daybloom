import { BookOpen, Coffee, Droplet, Dumbbell, Flame, Heart, Leaf, Moon, Sprout, Star, Sun, Target, type LucideIcon } from 'lucide-react'
import type { HabitArtId, HabitCover } from '../lib/growth.ts'

// Built-in covers. They are original vector shapes drawn here, not image files.
export const habitArt: { id: HabitArtId; label: string; from: string; to: string }[] = [
  { id: 'dawn', label: 'Dawn', from: '#ffd6a5', to: '#ffadad' },
  { id: 'leaves', label: 'Leaves', from: '#b7e4c7', to: '#2d6a4f' },
  { id: 'waves', label: 'Waves', from: '#a2d2ff', to: '#3a86ff' },
  { id: 'grid', label: 'Grid', from: '#e0c3fc', to: '#7b2cbf' },
]

function ArtShape({ id }: { id: HabitArtId }) {
  switch (id) {
    case 'dawn':
      return (
        <>
          <circle cx="78" cy="30" r="16" fill="#fff8e1" opacity="0.9" />
          <rect x="0" y="54" width="120" height="10" fill="#fff" opacity="0.35" />
        </>
      )
    case 'leaves':
      return (
        <>
          <ellipse cx="30" cy="30" rx="16" ry="8" fill="#d8f3dc" opacity="0.7" transform="rotate(-30 30 30)" />
          <ellipse cx="90" cy="38" rx="20" ry="9" fill="#95d5b2" opacity="0.6" transform="rotate(25 90 38)" />
        </>
      )
    case 'waves':
      return <path d="M0 40 Q 20 30 40 40 T 80 40 T 120 40 V 64 H 0 Z" fill="#fff" opacity="0.3" />
    case 'grid':
      return (
        <g stroke="#fff" strokeOpacity="0.28" strokeWidth="1">
          {[20, 40, 60, 80, 100].map((x) => (
            <line key={'v' + x} x1={x} y1="0" x2={x} y2="64" />
          ))}
          {[16, 32, 48].map((y) => (
            <line key={'h' + y} x1="0" y1={y} x2="120" y2={y} />
          ))}
        </g>
      )
  }
}

/** A built-in cover drawn as a vector. Decorative, so hidden from assistive tech. */
export function ArtCover({ id, className = '' }: { id: HabitArtId; className?: string }) {
  const art = habitArt.find((a) => a.id === id) ?? habitArt[0]
  const gid = 'habit-art-' + art.id
  return (
    <svg className={'habit-cover ' + className} viewBox="0 0 120 64" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={art.from} />
          <stop offset="1" stopColor={art.to} />
        </linearGradient>
      </defs>
      <rect width="120" height="64" fill={`url(#${gid})`} />
      <ArtShape id={art.id} />
    </svg>
  )
}

/** The cover shown on a habit card: a chosen photo, a built-in art cover, or nothing. */
export function HabitCoverBanner({ cover, name }: { cover?: HabitCover; name: string }) {
  if (!cover) return null
  if (cover.kind === 'art') return <ArtCover id={cover.id} />
  return <img className="habit-cover habit-cover-photo" src={cover.src} alt={`Cover for ${name}`} loading="lazy" decoding="async" />
}

// Icons a habit may use. The names match the allow-list in growth.ts.
export const habitIcons: Record<string, { label: string; icon: LucideIcon }> = {
  sprout: { label: 'Sprout', icon: Sprout },
  target: { label: 'Target', icon: Target },
  leaf: { label: 'Leaf', icon: Leaf },
  flame: { label: 'Flame', icon: Flame },
  dumbbell: { label: 'Dumbbell', icon: Dumbbell },
  book: { label: 'Book', icon: BookOpen },
  droplet: { label: 'Water', icon: Droplet },
  moon: { label: 'Sleep', icon: Moon },
  coffee: { label: 'Coffee', icon: Coffee },
  heart: { label: 'Heart', icon: Heart },
  star: { label: 'Star', icon: Star },
  sun: { label: 'Sun', icon: Sun },
}
