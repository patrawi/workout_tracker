import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/query-client.ts'
import { AuthProvider } from './context/AuthProvider.tsx'
import './index.css'
import Layout from './components/Layout.tsx'
import App from './App.tsx'
import { routeLoaders } from '@/lib/route-preload.ts'

// Manual service worker registration (more reliable than VitePWA's auto-inject)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js', { scope: '/' })
      .then(reg => console.log('[SW] Registered:', reg.scope))
      .catch(err => console.error('[SW] Registration failed:', err))
  })
}

const AnalyticsPage = lazy(routeLoaders['/analytics'])
const ProfilePage = lazy(routeLoaders['/profile'])
const HistoryPage = lazy(routeLoaders['/history'])
const DailyWorkoutPage = lazy(routeLoaders['/history/:date'])
const NutritionPage = lazy(routeLoaders['/nutrition'])
const CoachPage = lazy(routeLoaders['/coach'])
const LiveWorkoutPage = lazy(routeLoaders['/workout/live'])

const PAGE_FALLBACK = (
  <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-16 space-y-5 min-h-[60dvh]" aria-busy="true">
    <div className="skeleton h-9 w-48" />
    <div className="skeleton h-36 w-full rounded-2xl" />
    <div className="skeleton h-52 w-full rounded-2xl" />
  </main>
)

const app = (
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
          <Route path="/" element={<App />} />
          <Route
            path="/analytics"
            element={<Suspense fallback={PAGE_FALLBACK}><AnalyticsPage /></Suspense>}
          />
          <Route
            path="/profile"
            element={<Suspense fallback={PAGE_FALLBACK}><ProfilePage /></Suspense>}
          />
          <Route
            path="/history"
            element={<Suspense fallback={PAGE_FALLBACK}><HistoryPage /></Suspense>}
          />
          <Route
            path="/history/:date"
            element={<Suspense fallback={PAGE_FALLBACK}><DailyWorkoutPage /></Suspense>}
          />
          <Route
            path="/nutrition"
            element={<Suspense fallback={PAGE_FALLBACK}><NutritionPage /></Suspense>}
          />
          <Route
            path="/coach"
            element={<Suspense fallback={PAGE_FALLBACK}><CoachPage /></Suspense>}
          />
          <Route
            path="/workout/live"
            element={<Suspense fallback={PAGE_FALLBACK}><LiveWorkoutPage /></Suspense>}
          />
        </Route>
      </Routes>
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>
)

if (import.meta.env.DEV) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>{app}</StrictMode>
  )
} else {
  createRoot(document.getElementById('root')!).render(app)
}
