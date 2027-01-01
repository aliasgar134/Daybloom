import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/plus-jakarta-sans'
import { AppProvider } from './lib/context.tsx'
import App from './App.tsx'
import './styles.css'
import './details.css'
import './mobile.css'
import './life.css'
import './legacy.css'
import './os.css'

const flexProbe = document.createElement('div')
flexProbe.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden'
flexProbe.append(document.createElement('div'), document.createElement('div'))
document.body.append(flexProbe)
if (flexProbe.scrollHeight !== 1) document.documentElement.classList.add('no-flex-gap')
flexProbe.remove()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
)
if (import.meta.env.PROD && !window.Daybloom && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}
