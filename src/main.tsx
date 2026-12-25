import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import UpdatePrompt from './components/UpdatePrompt'
import { LanguageProvider } from './lib/i18n'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '@fontsource-variable/bricolage-grotesque/wdth.css'
import './index.css'
import './styles/polish.css'
import './styles/offline.css'
import './styles/plan.css'
import './styles/features.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LanguageProvider>
      <App />
      <UpdatePrompt />
    </LanguageProvider>
  </React.StrictMode>,
)
