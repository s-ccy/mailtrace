import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** Scrolls to and focuses the element named by the in-app location hash (e.g. /help#scoring). */
export function useHashTarget(ready = true): void {
  const { hash, pathname } = useLocation()
  useEffect(() => {
    if (!ready) return
    const id = decodeURIComponent(hash.replace(/^#/, ''))
    if (!id) return
    const target = document.getElementById(id)
    if (!target) return
    target.scrollIntoView({ block: 'start' })
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
    target.focus({ preventScroll: true })
  }, [hash, pathname, ready])
}
