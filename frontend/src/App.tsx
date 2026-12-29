import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { api, ApiError, setUnauthorizedHandler } from './api/client'
import { useTitle } from './lib/title'
import { buttonClass, ErrorState, Skeleton, ToastProvider } from './components/ui'
import Logo, { Doorway } from './components/Bird'
import { ErrorBoundary } from './components/ErrorBoundary'
import Landing from './pages/Landing'
import Auth from './pages/Auth'

// Dashboard code is split out so the landing page stays small.
const Layout = lazy(() => import('./components/Layout'))
const Overview = lazy(() => import('./pages/Overview'))
const RoutesPage = lazy(() => import('./pages/Routes'))
const RouteDetail = lazy(() => import('./pages/RouteDetail'))
const KeysPage = lazy(() => import('./pages/Keys'))
const LogsPage = lazy(() => import('./pages/Logs'))
const GettingStarted = lazy(() => import('./pages/GettingStarted'))

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
})

const PageLoading = () => (
  <div className="space-y-3 p-8" role="status" aria-label="Loading">
    <Skeleton className="h-8 w-48" />
    <Skeleton className="h-32 w-full" />
  </div>
)

function Protected() {
  const me = useQuery({ queryKey: ['me'], queryFn: api.me })
  if (me.isPending) return <PageLoading />
  if (me.error) {
    if ((me.error as ApiError).status === 401) return <Navigate to="/login" replace />
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="sr-only">Could not load your workspace</h1>
        <ErrorState message={me.error.message} onRetry={() => me.refetch()} />
      </main>
    )
  }
  return (
    <Suspense fallback={<PageLoading />}>
      <Layout user={me.data} />
    </Suspense>
  )
}

/** Public pages render immediately; a visitor who turns out to be logged in is sent to /app. */
function PublicOnly({ children }: { children: ReactNode }) {
  const me = useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: 30_000 })
  if (me.data) return <Navigate to="/app" replace />
  return children
}

/** Only a clear "no" hides signing up: if the question fails, the server still refuses by itself. */
function useSignupOpen() {
  const c = useQuery({ queryKey: ['auth-config'], queryFn: api.authConfig, staleTime: 30_000 })
  return c.data?.signup_open !== false
}
const Home = () => <Landing signupOpen={useSignupOpen()} />
const AuthPage = ({ mode }: { mode: 'login' | 'signup' }) => <Auth mode={mode} signupOpen={useSignupOpen()} />

function NotFound({ embedded }: { embedded?: boolean }) {
  useTitle('Not found')
  const Wrap = embedded ? 'div' : 'main'
  return (
    <Wrap className={embedded ? '' : 'flex min-h-dvh flex-col p-4 sm:p-6'}>
      {!embedded && <Link to="/" aria-label="Tooki home" className="self-start rounded-md"><Logo size={40} /></Link>}
      <div className="m-auto max-w-lg py-12 text-center">
        <Doorway crest={0.1} className="mx-auto h-52 w-52" />
        <h1 className="font-display mt-8 text-4xl sm:text-5xl">Nothing behind this door</h1>
        <p className="mt-4 text-muted">This page does not exist, or it has moved.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/app" className={buttonClass('primary')}>Go to the lookout</Link>
          <Link to="/" className={buttonClass('secondary')}>Home page</Link>
        </div>
      </div>
    </Wrap>
  )
}

function Shell() {
  const nav = useNavigate()
  useEffect(() => {
    // A 401 only means "session ended" inside the dashboard; public pages probe /me and stay put.
    setUnauthorizedHandler(() => {
      if (!window.location.pathname.startsWith('/app')) return
      queryClient.clear()
      nav('/login', { replace: true })
    })
  }, [nav])
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route path="/" element={<PublicOnly><Home /></PublicOnly>} />
        <Route path="/login" element={<PublicOnly><AuthPage mode="login" /></PublicOnly>} />
        <Route path="/signup" element={<PublicOnly><AuthPage mode="signup" /></PublicOnly>} />
        <Route path="/app" element={<Protected />}>
          <Route index element={<Overview />} />
          <Route path="getting-started" element={<GettingStarted />} />
          <Route path="routes" element={<RoutesPage />} />
          <Route path="routes/:id" element={<RouteDetail />}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path=":tab" element={null} />
          </Route>
          <Route path="keys" element={<KeysPage />} />
          <Route path="logs" element={<LogsPage />} />
          <Route path="*" element={<NotFound embedded />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <ErrorBoundary><Shell /></ErrorBoundary>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  )
}
