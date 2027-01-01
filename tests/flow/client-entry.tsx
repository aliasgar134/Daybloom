// Bundle entry for the jsdom flow checks. It mounts the real app and is never shipped.
import { createRoot } from 'react-dom/client'
import { AppProvider } from '../../src/lib/context.tsx'
import App from '../../src/App.tsx'

export function mount(el: HTMLElement) {
  createRoot(el).render(
    <AppProvider>
      <App />
    </AppProvider>,
  )
}
