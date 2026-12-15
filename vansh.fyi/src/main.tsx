import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import HomeContent from './components/HomeContent'
import { reportWebVitals } from './vitals'

import ClarityConsent from './components/ClarityConsent'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App><HomeContent /></App>
    <ClarityConsent enabled={import.meta.env.PROD} />
  </StrictMode>,
)

reportWebVitals()
