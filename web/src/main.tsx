import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/app.css'
import { App } from './App'

// Tanılama: ?debug ile konsoldan window.__atolye erişimi (otomatik doğrulama için)
if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
  void import('./state/store').then((m) => { (window as unknown as { __atolye: unknown }).__atolye = m.store })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
