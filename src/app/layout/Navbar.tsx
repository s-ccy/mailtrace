import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { BookOpen, CircleQuestionMark, GraduationCap, House, Menu, ScanSearch, Settings, ShieldCheck, X } from 'lucide-react'
import { BrandMark } from './BrandMark'

export const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: House, end: true },
  { to: '/analyser', label: 'Phishing Analyser', icon: ScanSearch, end: false },
  { to: '/learn', label: 'Learning Centre', icon: BookOpen, end: false },
  { to: '/training', label: 'SOC Training', icon: GraduationCap, end: false },
  { to: '/help', label: 'Help & About', icon: CircleQuestionMark, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
] as const

const MENU_ID = 'primary-navigation-menu'

export function Navbar() {
  const [open, setOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLUListElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const location = useLocation()

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    if (returnFocus) toggleRef.current?.focus()
  }, [])

  // Close after navigation (selecting an item).
  useEffect(() => {
    setOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!open) return undefined
    menuRef.current?.querySelector<HTMLAnchorElement>('a')?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close(true)
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) close(false)
    }
    const desktop = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 1024px)') : undefined
    const onResize = () => desktop?.matches && setOpen(false)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    desktop?.addEventListener?.('change', onResize)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
      desktop?.removeEventListener?.('change', onResize)
    }
  }, [open, close])

  return (
    <header className="navbar">
      <nav ref={navRef} className="navbar__inner" aria-label="Main">
        <Link to="/" className="navbar__brand" aria-label="MailTrace — Overview">
          <BrandMark className="navbar__brand-mark" />
          <span>
            MailTrace
            <span className="navbar__brand-tag" aria-hidden="true">
              Email investigation &amp; learning
            </span>
          </span>
        </Link>
        <button
          ref={toggleRef}
          type="button"
          className="navbar__toggle"
          aria-expanded={open}
          aria-controls={MENU_ID}
          onClick={() => setOpen(value => !value)}
        >
          {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          <span>Menu</span>
        </button>
        <ul ref={menuRef} id={MENU_ID} className="navbar__menu" data-open={open}>
          {NAV_ITEMS.map(item => (
            <li key={item.to}>
              <NavLink to={item.to} end={item.end} className="navbar__link" onClick={() => setOpen(false)}>
                <item.icon size={18} aria-hidden="true" className="navbar__icon" />
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  )
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer__inner">
        <p style={{ margin: 0 }} className="cluster">
          <ShieldCheck size={16} aria-hidden="true" />
          MailTrace processes emails locally on your device. Nothing is uploaded.
        </p>
        <nav aria-label="Footer">
          <ul>
            <li>
              <Link to="/help">Help &amp; About</Link>
            </li>
            <li>
              <Link to="/learn/glossary">Glossary</Link>
            </li>
            <li>
              <Link to="/analyser/samples">Sample library</Link>
            </li>
            <li>
              <Link to="/settings">Settings</Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  )
}
