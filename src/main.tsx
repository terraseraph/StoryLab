import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './install' // catch the browser's install offer as early as possible
import { UpdatePrompt } from './UpdatePrompt'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <UpdatePrompt />
  </StrictMode>,
)
