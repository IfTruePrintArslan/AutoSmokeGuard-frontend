import { useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { closeMobileNav } from '../../features/ui/uiSlice'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import Toaster from '../ui/Toast'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import useScrollRestoration from '../../hooks/useScrollRestoration'
import { pageLabelFor } from '../../lib/pageLabels'

// `children` / `label` let the catch-all route render a page inside the shell
// (sidebar + topbar) without being a registered route; normal routes use the
// Outlet and the label derived from the URL.
export default function AppLayout({ children, label }) {
  const dispatch = useDispatch()
  const mobileNavOpen = useSelector((s) => s.ui.mobileNavOpen)
  const { pathname } = useLocation()
  const pageLabel = label || pageLabelFor(pathname)
  useDocumentTitle(pageLabel)
  const mainRef = useRef(null)
  useScrollRestoration(mainRef)

  // Move focus to <main> without touching the URL hash (the router owns it).
  function skipToMain(e) {
    e.preventDefault()
    const main = document.getElementById('main')
    main?.focus()
  }

  return (
    /*
     * Responsive shell:
     * - lg+ : fixed full-viewport box (h-screen + overflow-hidden); the 236px
     *   sidebar rail is in-flow and the content area scrolls internally.
     * - <lg : natural height (min-h-screen) so the whole page scrolls normally;
     *   the sidebar is removed from flow and rendered as an off-canvas drawer.
     */
    <div
      className="flex min-h-screen min-[769px]:h-screen min-[769px]:overflow-hidden"
      style={{ background: 'var(--color-bg)' }}
    >
      <a
        href="#main"
        onClick={skipToMain}
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[300] focus:rounded-[9px] focus:bg-[#fafafa] focus:px-4 focus:py-2.5 focus:text-[13px] focus:font-semibold focus:text-[#0a0a0a] focus:no-underline"
      >
        Skip to main content
      </a>

      <Sidebar />

      {/* Backdrop — only visible while the mobile drawer is open (<lg) */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 min-[769px]:hidden"
          aria-hidden="true"
          onClick={() => dispatch(closeMobileNav())}
        />
      )}

      {/* Main column */}
      <div className="flex flex-col min-w-0 flex-1">
        <Topbar label={pageLabel} />

        {/* Content area — scrollable on desktop, grows naturally on mobile.
            `relative` keeps absolutely positioned children (sr-only text) inside
            this scroll box; without it they lengthen the whole document. */}
        <main ref={mainRef} id="main" tabIndex={-1} className="relative flex-1 outline-none min-[769px]:overflow-auto p-4 sm:p-5 min-[769px]:px-7 min-[769px]:py-6">
          {children ?? <Outlet />}
        </main>
      </div>

      <Toaster />
    </div>
  )
}
