import { createRoot } from 'react-dom/client'
import { AppProvider } from '../src/lib/context.tsx'
import App from '../src/App.tsx'
export function mount(el: HTMLElement) {
  const root = createRoot(el)
  root.render(
    <AppProvider>
      <App />
    </AppProvider>,
  )
  return () => root.unmount()
}
