import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import './styles/theme.css'
import './styles/cms.css'
import './styles/editors.css'
import './styles/changes9.css'
import './styles/jsonStudio.css'
import './styles/loadingUx.css'
import './styles/discovery.css'
import './styles/notifications.css'
import './styles/chat.css'
import './styles/phase2.css'
import './styles/prepAndSyllabus.css'
import './styles/mcqBank.css'
import App from './App.jsx'


createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
