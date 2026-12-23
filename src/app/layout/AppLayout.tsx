import { Suspense, useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Footer, Navbar } from './Navbar'
import { hasNavigated, markNavigated } from './navigationState'

function PageFallback() {
  return (
    <div className="page" role="status" aria-live="polite">
      <p className="muted">Loading…</p>
    </div>
  )
}

export function AppLayout() {
  const location = useLocation()
  const previousPath = useRef<string | null>(null)
  // Marked during render so child pages (whose effects run first) already see the navigation.
  if (previousPath.current !== location.pathname) {
    if (previousPath.current !== null) markNavigated()
    previousPath.current = location.pathname
  }

  useEffect(() => {
    if (!hasNavigated()) return
    if (location.hash) return
    try {
      window.scrollTo(0, 0)
    } catch {
      // scrollTo is unavailable in some test environments.
    }
  }, [location.pathname, location.hash])

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content" onClick={event => {
        event.preventDefault()
        document.getElementById('main-content')?.focus()
      }}>
        Skip to main content
      </a>
      <Navbar />
      <main id="main-content" className="app-main" tabIndex={-1}>
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
    </div>
  )
}
