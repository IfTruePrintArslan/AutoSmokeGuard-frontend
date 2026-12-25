import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

// How long to wait for a page to grow tall enough to be scrolled back to.
const RESTORE_TIMEOUT_MS = 2000

// The app scrolls <main> on desktop and the document on phones, and the router
// resets neither. A newly opened page starts at the top, browser back/forward
// returns to where that entry was left, and a query-only change (filters,
// paging) stays put.
export default function useScrollRestoration(ref) {
  const { pathname, key } = useLocation()
  const navigationType = useNavigationType()
  const positions = useRef(new Map())
  const current = useRef({ key, pathname })

  useEffect(() => {
    const el = ref.current
    const save = () => {
      positions.current.set(current.current.key, { main: el.scrollTop, page: document.documentElement.scrollTop })
    }
    el.addEventListener('scroll', save, { passive: true })
    window.addEventListener('scroll', save, { passive: true })
    return () => {
      el.removeEventListener('scroll', save)
      window.removeEventListener('scroll', save)
    }
  }, [ref])

  // A layout effect, so the outgoing page's position is never painted.
  useLayoutEffect(() => {
    const previous = current.current
    current.current = { key, pathname }
    const el = ref.current
    const page = document.documentElement
    if (previous.key === key) return undefined
    if (previous.pathname === pathname) {
      positions.current.set(key, { main: el.scrollTop, page: page.scrollTop })
      return undefined
    }

    const target = (navigationType === 'POP' && positions.current.get(key)) || { main: 0, page: 0 }
    const deadline = Date.now() + RESTORE_TIMEOUT_MS
    let frame = null
    const stop = () => cancelAnimationFrame(frame)
    const apply = () => {
      el.scrollTop = target.main
      page.scrollTop = target.page
      const reached = Math.abs(el.scrollTop - target.main) < 2 && Math.abs(page.scrollTop - target.page) < 2
      if (!reached && Date.now() < deadline) frame = requestAnimationFrame(apply)
    }
    apply()

    // The user's own scrolling always wins over a pending restore.
    const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown']
    inputs.forEach((type) => window.addEventListener(type, stop, { passive: true }))
    return () => {
      stop()
      inputs.forEach((type) => window.removeEventListener(type, stop))
    }
  }, [key, pathname, navigationType, ref])
}
