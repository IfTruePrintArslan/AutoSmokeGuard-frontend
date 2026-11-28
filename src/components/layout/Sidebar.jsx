import { useEffect } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { logout } from '../../features/auth/authSlice'
import { closeMobileNav, toggleSidebarCollapse, SIDEBAR_COLLAPSED_KEY } from '../../features/ui/uiSlice'
import { selectActiveJobCount, syncActiveJobs } from '../../features/analysis/analysisSlice'
import useMediaQuery from '../../hooks/useMediaQuery'
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap'

// Below this width the sidebar is an off-canvas drawer (see the
// `min-[769px]:` Tailwind breakpoints used throughout this file); at or
// above it, it's the always-visible static rail.
const DRAWER_MEDIA_QUERY = '(max-width: 768px)'

/* ---------- SVG Icons (verbatim from 02_dashboard.html, JSX-ified) ---------- */

function IconDashboard() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  )
}

function IconUpload() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v3a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-3" />
      <path d="M12 3v12" />
      <path d="m7 8 5-5 5 5" />
    </svg>
  )
}

function IconAnalysis() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
      <circle cx="12" cy="12" r="3.5" />
    </svg>
  )
}

function IconReports() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z" />
      <path d="M14 2v5h5" />
      <path d="M9 13h6" />
      <path d="M9 17h4" />
    </svg>
  )
}

function IconHistory() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  )
}

function IconSettings() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h0a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55h0a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v0a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z" />
    </svg>
  )
}

function IconLogout() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  )
}

/* Chevron-left icon for the collapse toggle */
function IconChevronLeft() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  )
}

/* Chevron-right icon for the expand toggle */
function IconChevronRight() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18l6-6-6-6" />
    </svg>
  )
}

/* ---------- Styled hover tooltip ---------- */
// Only meaningful on the desktop rail while it is collapsed (labels are
// hidden then). `onlyWhenCollapsed` keeps it out of the way otherwise so an
// expanded sidebar never drops a tooltip onto the page text. The reveal is
// delayed so merely moving the pointer across the rail does not flash them,
// and it also shows for keyboard focus.
function RailTooltip({ label, onlyWhenCollapsed = false, collapsed = false }) {
  const visibility = onlyWhenCollapsed
    ? collapsed
      ? 'hidden min-[769px]:block'
      : 'hidden'
    : ''
  return (
    <span
      role="tooltip"
      className={`pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 whitespace-nowrap rounded-md border border-[#2e2e2e] bg-[#1a1a1a] px-2 py-1 text-[12px] font-medium text-[#ededed] opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-hover:delay-500 group-focus-visible:opacity-100 z-[60] ${visibility}`}
    >
      {label}
    </span>
  )
}

/* ---------- NavLink helper ---------- */
function SideNavLink({ to, icon, children, badge, onNavigate, collapsed }) {
  return (
    <NavLink
      to={to}
      onClick={onNavigate}
      className={({ isActive }) =>
        [
          'relative group flex items-center gap-[11px] px-[10px] py-[9px] rounded-[9px] no-underline font-medium text-[13.5px] mb-[2px] transition-colors',
          collapsed ? 'min-[769px]:justify-center' : '',
          isActive
            ? 'bg-[#1d1d1d] text-[#fafafa] font-semibold [&_svg]:opacity-100'
            : 'text-[#a3a3a3] [&_svg]:opacity-75',
        ].join(' ')
      }
    >
      {icon}
      <span className={collapsed ? 'min-[769px]:hidden' : undefined}>
        {children}
      </span>
      {badge && (
        <span
          className={[
            'ml-auto text-[10.5px] font-semibold bg-[#262626] text-[#a3a3a3] px-[7px] py-[2px] rounded-full',
            collapsed ? 'min-[769px]:hidden' : '',
          ].join(' ')}
        >
          {badge}
        </span>
      )}
      <RailTooltip label={String(children)} onlyWhenCollapsed collapsed={collapsed} />
    </NavLink>
  )
}

/* ---------- Sidebar ---------- */
export default function Sidebar() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const user = useSelector((state) => state.auth.user)
  const mobileNavOpen = useSelector((state) => state.ui.mobileNavOpen)
  const collapsed = useSelector((state) => state.ui.sidebarCollapsed)
  // Goes through the shared selector — hand-rolling this filter here (and
  // separately in AnalysisPage) is what produced a phantom "N running"
  // badge that never matched what was actually still in flight.
  const activeCount = useSelector(selectActiveJobCount)
  const isDrawerViewport = useMediaQuery(DRAWER_MEDIA_QUERY)
  // Only ever true for the off-canvas drawer, closed, on a narrow viewport —
  // never on the always-visible desktop rail, which ignores `mobileNavOpen`
  // entirely and must stay fully interactive regardless of this value.
  const drawerClosed = isDrawerViewport && !mobileNavOpen

  const closeNav = () => dispatch(closeMobileNav())

  // Jobs started elsewhere (other tab, API, before a reload) never enter the
  // tracked set on their own — sync it so the "N running" badge is truthful.
  useEffect(() => {
    if (!user) return undefined
    dispatch(syncActiveJobs())
    const t = setInterval(() => {
      if (!document.hidden) dispatch(syncActiveJobs())
    }, 10000)
    return () => clearInterval(t)
  }, [dispatch, user])

  // Drawer-as-modal: focus moves in on open, Tab is trapped, Esc closes, and
  // focus returns to the hamburger on close. Only while it is actually the
  // off-canvas drawer — never the desktop rail.
  const drawerOpen = isDrawerViewport && mobileNavOpen
  const asideRef = useModalFocusTrap(drawerOpen, closeNav)

  // Lock background scroll while the drawer is open.
  useEffect(() => {
    if (!drawerOpen) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [drawerOpen])

  // Crossing up to the desktop breakpoint closes a stale open drawer so it
  // doesn't reappear when shrinking back.
  useEffect(() => {
    if (!isDrawerViewport && mobileNavOpen) dispatch(closeMobileNav())
  }, [isDrawerViewport, mobileNavOpen, dispatch])

  // Persist the rail collapse across reloads.
  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0')
    } catch {
      /* storage unavailable — non-fatal */
    }
  }, [collapsed])

  // Derive display values — fall back to static placeholder if no user
  const displayName = user?.full_name || 'Account'
  const displaySub = user?.email || ''
  // Avatar initials: up to 2 chars from name
  const initials = displayName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  async function handleLogout() {
    dispatch(closeMobileNav())
    // logout() is an async thunk now — it always resolves (it swallows its
    // own network errors) after clearing local auth state.
    await dispatch(logout())
    navigate('/login')
  }

  return (
    <aside
      ref={asideRef}
      tabIndex={-1}
      // A closed off-canvas drawer is still in the DOM (it's animated via
      // transform, not unmounted), so without this it stays fully focusable
      // and in the tab order while invisible off-screen. `inert` removes it
      // from the tab order and blocks interaction; `aria-hidden` is the
      // fallback for browsers/AT that don't honour `inert`. Never applied on
      // the desktop rail, which must stay reachable at all times.
      inert={drawerClosed ? true : undefined}
      aria-hidden={drawerClosed}
      className={[
        // Base: always full width; on ≥769px collapsed → shrink to rail
        'flex flex-col flex-shrink-0 py-5',
        collapsed
          ? 'w-[236px] min-[769px]:w-[68px] px-[14px] min-[769px]:px-[10px]'
          : 'w-[236px] px-[14px]',
        // Width + padding animate
        'transition-[width,padding] duration-200 ease-out',
        // <769px : off-canvas drawer
        'fixed inset-y-0 left-0 z-50 transition-transform duration-200 ease-out',
        mobileNavOpen ? 'translate-x-0' : '-translate-x-full',
        // ≥769px : static in-flow rail
        'min-[769px]:static min-[769px]:translate-x-0 min-[769px]:z-auto',
      ].join(' ')}
      style={{
        borderRight: '1px solid var(--color-line)',
        background: '#0e0e0e',
      }}
    >
      {/* Logo header */}
      <div
        className={[
          'flex items-center pb-[22px] pt-[4px]',
          collapsed
            ? 'min-[769px]:flex-col min-[769px]:justify-center min-[769px]:gap-3 px-[2px] gap-0'
            : 'gap-[10px] px-[10px]',
        ].join(' ')}
      >
        {/* Shield logo mark — stays visible in the collapsed rail */}
        <div
          data-testid="brand-mark"
          className="flex items-center justify-center rounded-[10px] bg-[#fafafa]"
          style={{ width: '34px', height: '34px', flexShrink: 0 }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2 4 5.5v5.2c0 4.9 3.4 9.5 8 10.8 4.6-1.3 8-5.9 8-10.8V5.5z" />
            <path d="m9 12 2 2 4-4.5" />
          </svg>
        </div>

        {/* Logo text — hidden at ≥769px when collapsed */}
        <div className={collapsed ? 'min-[769px]:hidden' : undefined}>
          <div className="font-bold text-[14.5px] leading-none tracking-[-0.02em]">
            AutoSmoke<span className="text-[#a3a3a3]">Guard</span>
          </div>
          <div className="text-[10.5px] text-muted mt-[1px]">Emission monitoring</div>
        </div>

        {/* Collapse/expand toggle — only rendered at ≥769px (a display:none
            control would be the focus trap's unfocusable first stop) */}
        {!isDrawerViewport && <button
          onClick={() => dispatch(toggleSidebarCollapse())}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={[
            'relative group hidden min-[769px]:flex items-center justify-center rounded-[7px] text-muted',
            'hover:text-[#a3a3a3] hover:bg-[#1a1a1a] transition-colors',
            // When expanded: push it to the far right with ml-auto
            collapsed ? 'min-[769px]:ml-0' : 'ml-auto',
          ].join(' ')}
          style={{
            width: '28px',
            height: '28px',
            flexShrink: 0,
            border: '1px solid var(--color-line)',
            background: 'transparent',
            cursor: 'pointer',
          }}
        >
          {collapsed ? <IconChevronRight /> : <IconChevronLeft />}
          <RailTooltip label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} />
        </button>}
      </div>

      {/* Workspace section label — hidden at ≥769px when collapsed */}
      <div
        className={[
          'text-[10.5px] font-semibold tracking-[0.09em] uppercase text-muted px-[10px] pt-[14px] pb-[8px]',
          collapsed ? 'min-[769px]:hidden' : '',
        ].join(' ')}
      >
        Workspace
      </div>
      <nav aria-label="Primary" className="flex flex-col">
        <SideNavLink to="/dashboard" icon={<IconDashboard />} onNavigate={closeNav} collapsed={collapsed}>
          Dashboard
        </SideNavLink>
        <SideNavLink to="/upload" icon={<IconUpload />} onNavigate={closeNav} collapsed={collapsed}>
          Upload
        </SideNavLink>
        <SideNavLink to="/analysis" icon={<IconAnalysis />} badge={activeCount > 0 ? `${activeCount} running` : undefined} onNavigate={closeNav} collapsed={collapsed}>
          Live Analysis
        </SideNavLink>
        <SideNavLink to="/reports" icon={<IconReports />} onNavigate={closeNav} collapsed={collapsed}>
          Reports
        </SideNavLink>
        <SideNavLink to="/history" icon={<IconHistory />} onNavigate={closeNav} collapsed={collapsed}>
          History
        </SideNavLink>
      </nav>

      {/* System section label — hidden at ≥769px when collapsed */}
      <div
        className={[
          'text-[10.5px] font-semibold tracking-[0.09em] uppercase text-muted px-[10px] pt-[14px] pb-[8px]',
          collapsed ? 'min-[769px]:hidden' : '',
        ].join(' ')}
      >
        System
      </div>
      <nav aria-label="System" className="flex flex-col">
        <SideNavLink to="/settings" icon={<IconSettings />} onNavigate={closeNav} collapsed={collapsed}>
          Settings
        </SideNavLink>
      </nav>

      {/* Footer */}
      <div className="mt-auto">
        {/* User card */}
        <div
          className={[
            'flex items-center p-[10px] rounded-[10px]',
            collapsed ? 'min-[769px]:justify-center gap-0' : 'gap-[10px]',
          ].join(' ')}
          style={{
            border: '1px solid var(--color-line)',
            background: '#141414',
          }}
        >
          {/* Avatar — hidden at ≥769px when collapsed */}
          <div
            className={[
              'flex items-center justify-center rounded-full text-[12px] font-semibold text-white',
              collapsed ? 'min-[769px]:hidden' : '',
            ].join(' ')}
            style={{ width: '32px', height: '32px', background: '#3a3a3a', flexShrink: 0 }}
          >
            {initials}
          </div>

          {/* Name + email — hidden at ≥769px when collapsed */}
          <div
            className={[
              'min-w-0',
              collapsed ? 'min-[769px]:hidden' : '',
            ].join(' ')}
            style={{ flex: 1 }}
          >
            <b className="block text-[12.5px] font-semibold truncate" title={displayName}>{displayName}</b>
            <span className="text-[11px] text-muted truncate block" title={displaySub || undefined}>{displaySub}</span>
          </div>

          {/* Logout button — hidden at ≥769px when collapsed */}
          <button
            onClick={handleLogout}
            aria-label="Sign out"
            className="relative group w-11 h-11 min-[769px]:w-7 min-[769px]:h-7"
            style={{
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'transparent',
              border: '1px solid var(--color-line)',
              borderRadius: '7px',
              color: 'var(--color-muted)',
              cursor: 'pointer',
              transition: 'color 0.15s, border-color 0.15s',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = '#f87171'
              e.currentTarget.style.borderColor = 'rgba(248,113,113,0.3)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--color-muted)'
              e.currentTarget.style.borderColor = 'var(--color-line)'
            }}
          >
            <IconLogout />
            <RailTooltip label="Sign out" />
          </button>
        </div>
      </div>
    </aside>
  )
}
