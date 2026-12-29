import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import { ToastProvider } from './components/ui'
import Landing from './pages/Landing'
import lookout from '../../docs/images/lookout.png'

const REPO = 'https://github.com/aman0-007/tooki'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Landing site={{
          repo: REPO,
          start: `${REPO}#open-your-first-door`,
          api: `${REPO}/blob/main/docs/openapi.yaml`,
          preview: <img src={lookout} width={2560} height={1880} loading="lazy" alt="The lookout: requests let in and turned away over the last day, with a chart" className="mt-10 h-auto w-full rounded-lg" />,
        }} />
      </BrowserRouter>
    </ToastProvider>
  </StrictMode>,
)
