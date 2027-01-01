import { useId, useMemo } from 'react'
import { device } from '../lib/device.ts'
import type { UsageApp } from '../lib/model.ts'
export function AppIcon({ app, size = 25 }: { app: UsageApp; size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const custom = useMemo(() => app.pkg && device?.icon(app.pkg), [app.pkg])
  const name = app.name.toLowerCase().trim()
  if (custom && custom.startsWith('data:image/png;base64,'))
    return <img alt="" width={size} height={size} src={custom} />
  let icon
  switch (name) {
    case 'instagram':
      icon = (
        <>
          <defs>
            <radialGradient id={id} cx="10%" cy="105%" r="127%">
              <stop stopColor="#ffcf51" offset=".06" />
              <stop stopColor="#fc623b" offset=".34" />
              <stop stopColor="#ee1468" offset=".61" />
              <stop stopColor="#a12ab8" offset=".83" />
              <stop stopColor="#5549dc" offset="1" />
            </radialGradient>
          </defs>
          <rect x="0" y="0" width="32" height="32" rx="8.6" fill={`url(#${id})`} />
          <g fill="none" stroke="white" strokeWidth="2.4">
            <rect x="5.5" y="5.5" width="21" height="21" rx="6.2" />
            <circle cx="16" cy="16" r="5.1" />
          </g>
          <circle cx="22.4" cy="9.8" r="1.5" fill="white" />
        </>
      )
      break
    case 'youtube':
      icon = (
        <>
          <rect x="0" y="4.8" width="32" height="22.4" rx="6.2" fill="#ff1515" />
          <path fill="white" d="M13 10.6v10.8L22.3 16z" />
        </>
      )
      break
    case 'whatsapp':
      icon = (
        <>
          <path fill="#21c663" d="M3.7 23.4A15 15 0 1 1 9 29L.5 31.5Z" />
          <path stroke="#fff" fill="none" strokeWidth="1.9" d="M6.2 22.1A11.7 11.7 0 1 1 10 25.9l-5.3 1.4Z" />
          <path
            fill="#fff"
            d="M11.6 9.1c.5 0 .9 0 1.1.6l1.6 3.4c.3.7-.1 1.1-.5 1.6l-.8 1c-.2.3.1 1.1 1.8 2.6 1.6 1.5 2.3 1.6 2.6 1.3l1.5-1.8c.3-.4.7-.4 1.2-.2l3.4 1.7c.4.2.4.7.2 1.4-.4 1.4-2.1 2.6-4.4 2.4-3.6-.4-9.4-5.1-10.5-9.6-.5-2.2.6-4.6 2.8-4.4Z"
          />
        </>
      )
      break
    case 'spotify':
      icon = (
        <>
          <circle cx="16" cy="16" r="16" fill="#1ed760" />
          <path
            d="M6 11Q17 7 26 13M7 16Q17 12 24 18M8 21Q16 18 23 23"
            fill="none"
            stroke="#12221c"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        </>
      )
      break
    case 'chrome':
      icon = (
        <>
          <circle cx="16" cy="16" r="15.5" fill="#f8bf12" />
          <path d="M2.6 8.3A15.5 15.5 0 0 0 16 31.5L25 16H7z" fill="#21965b" />
          <path d="M2.6 8.3A15.5 15.5 0 0 1 29.3 8.2H16l-6 13Z" fill="#e94335" />
          <circle cx="16" cy="16" r="7" fill="#3585fc" stroke="white" strokeWidth="2" />
        </>
      )
      break
    case 'gmail':
      icon = (
        <>
          <path
            d="M4 27V7l12 9L28 7v20"
            strokeWidth="6.3"
            strokeLinejoin="round"
            fill="none"
            stroke="#db4237"
          />
          <path d="M4 27V13" strokeWidth="6.3" stroke="#3488ef" />
          <path d="M28 27V13" strokeWidth="6.3" stroke="#37a666" />
        </>
      )
      break
    case 'maps':
    case 'google maps':
      icon = (
        <>
          <path d="M16 31S5 19 5 12a11 11 0 1 1 22 0c0 7-11 19-11 19" fill="#3ca668" />
          <path d="M6 8Q10-3 22 3L9 22Q4 14 6 8" fill="#e45941" />
          <circle cx="16" cy="12" r="4" fill="white" />
        </>
      )
      break
    default:
      return (
        <span
          aria-hidden="true"
          className="letter-icon"
          style={{ width: size, height: size, fontSize: size * 0.5 }}
        >
          {app.name.charAt(0).toUpperCase()}
        </span>
      )
  }
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32">
      {icon}
    </svg>
  )
}
