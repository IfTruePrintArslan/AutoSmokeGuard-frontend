import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, matchPath, useLocation, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { openMobileNav } from '../../features/ui/uiSlice'
import { apiGet, mediaUrl } from '../../lib/api'
import SeverityBadge from '../ui/SeverityBadge'
import Spinner from '../ui/Spinner'
import { pageLabelFor } from '../../lib/pageLabels'
import { formatDateTime } from '../../lib/format'
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap'

/* ── Command palette — ⌘K / Ctrl+K, searches /api/history?search= ──
   Mounted by the parent only while open, so its local state (query,
   results, activeIndex) starts fresh every time without needing a
   "reset on open" effect. */
// `search.q` is the query the stored results belong to. Results only render
// while it equals the current input, so a late response for an older query
// (or the previous list after the input changed) can never be shown.
const NO_RESULTS = []

// Mac keyboards use Command for the palette shortcut; everything else Ctrl.
// (The key handler accepts both, so the hint only needs to be truthful.)
function isMacPlatform() {
  if (typeof navigator === 'undefined') return false
  return /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || '')
}

function shortId(id) {
  return id ? String(id).slice(0, 8) : ''
}

function ResultThumb({ row }) {
  if (row.preview_url) {
    return <img src={mediaUrl(row.preview_url)} alt="" className="thumb object-cover shrink-0" />
  }
  const isImage = row.media?.media_type === 'image'
  return (
    <div
      className="w-[52px] h-[34px] rounded-[7px] bg-[#1f1f1f] border border-line-2 flex items-center justify-center text-muted shrink-0"
      aria-hidden="true"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {isImage ? (
          <>
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <circle cx="9" cy="10" r="1.6" />
            <path d="m21 16-5-5-9 9" />
          </>
        ) : (
          <>
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="m10 9.5 5 2.5-5 2.5z" />
          </>
        )}
      </svg>
    </div>
  )
}
const EMPTY_SEARCH = { q: '', results: NO_RESULTS, error: false }

function CommandPalette({ onClose }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState(EMPTY_SEARCH)
  const [activeIndex, setActiveIndex] = useState(0)
  const pending = query.trim() !== '' && search.q !== query
  const results = search.q === query ? search.results : NO_RESULTS
  const inputRef = useRef(null)
  // Escape + focus-in-on-open/Tab-trap/focus-restore-on-close are handled by
  // the shared hook; the search-result ArrowUp/ArrowDown/Enter navigation
  // below stays local to this component.
  const dialogRef = useModalFocusTrap(true, onClose)

  useEffect(() => {
    const id = setTimeout(() => inputRef.current?.focus(), 0)
    return () => clearTimeout(id)
  }, [])

  useEffect(() => {
    if (!query.trim()) return undefined
    // Each query gets its own controller. When the query changes (or the
    // palette unmounts) the previous request is aborted and, as a backstop
    // for responses that resolve anyway, its result is ignored.
    const controller = new AbortController()
    const id = setTimeout(async () => {
      try {
        const data = await apiGet(`/api/history?search=${encodeURIComponent(query)}&page_size=8`, { signal: controller.signal })
        if (controller.signal.aborted) return
        setSearch({ q: query, results: data.results || NO_RESULTS, error: false })
        setActiveIndex(0)
      } catch (err) {
        if (controller.signal.aborted || err?.name === 'AbortError') return
        setSearch({ q: query, results: NO_RESULTS, error: true })
      }
    }, 250)
    return () => {
      clearTimeout(id)
      controller.abort()
    }
  }, [query])

  function handleQueryChange(value) {
    setQuery(value)
    if (!value.trim()) setSearch(EMPTY_SEARCH)
  }

  const openResult = useCallback((row) => {
    if (!row) return
    onClose()
    navigate(`/analysis/${row.analysis_id}`)
  }, [navigate, onClose])

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIndex((i) => Math.min(i + 1, Math.max(results.length - 1, 0)))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIndex((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        openResult(results[activeIndex])
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [results, activeIndex, onClose, openResult])

  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-start justify-center pt-[12vh] p-4">
      <div className="absolute inset-0 bg-black/60" aria-hidden="true" onClick={onClose} />
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Search analyses" className="relative card w-full max-w-[520px] overflow-hidden">
        <div className="flex items-center gap-[9px] px-4 h-12 border-b border-line">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="Search analyses by filename…"
            aria-label="Search analyses by filename"
            className="flex-1 bg-transparent border-none outline-none text-[13.5px] text-text placeholder:text-muted"
          />
          {pending && <Spinner size={14} />}
        </div>
        <div className="max-h-[320px] overflow-y-auto py-1.5">
          {!query.trim() ? (
            <div className="px-4 py-6 text-[12.5px] text-muted text-center">Start typing to search analyses by filename.</div>
          ) : pending ? (
            <div className="px-4 py-6 text-[12.5px] text-muted text-center">Searching…</div>
          ) : search.error ? (
            <div role="alert" className="px-4 py-6 text-[12.5px] text-muted text-center">Search failed. Try again.</div>
          ) : results.length === 0 ? (
            <div className="px-4 py-6 text-[12.5px] text-muted text-center">No matches for &quot;{query}&quot;.</div>
          ) : (
            results.map((row, i) => (
              <button
                key={row.analysis_id}
                type="button"
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-left border-none cursor-pointer ${i === activeIndex ? 'bg-accent-glow' : 'bg-transparent'}`}
                onMouseEnter={() => setActiveIndex(i)}
                onClick={() => openResult(row)}
              >
                <ResultThumb row={row} />
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-[550] truncate">{row.media?.filename}</div>
                  <div className="text-[11px] text-text-2 mt-0.5 truncate">
                    {[formatDateTime(row.created_at, ''), shortId(row.analysis_id) && `ID ${shortId(row.analysis_id)}`]
                      .filter(Boolean)
                      .join(' · ')}
                    {' · '}
                    <span className="capitalize">{row.status}</span>
                  </div>
                </div>
                {row.overall_severity && <SeverityBadge severity={row.overall_severity} />}
              </button>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

export default function Topbar({ label: labelOverride }) {
  const { pathname } = useLocation()
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const label = labelOverride || pageLabelFor(pathname)
  // On /analysis/:id the breadcrumb reads "Analyses / <filename>"; the name
  // comes from the detail the page itself loaded (falls back to "Analysis").
  const detailMatch = matchPath({ path: '/analysis/:analysisId', end: true }, pathname)
  const detailFilename = useSelector((s) =>
    detailMatch ? s.analysis?.detail?.byId?.[detailMatch.params.analysisId]?.media?.filename : null
  )
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [mac] = useState(isMacPlatform)
  const desktopTriggerRef = useRef(null)
  const compactTriggerRef = useRef(null)
  const wasOpen = useRef(false)

  // When the palette closes (Esc, backdrop, picking a result) put focus on
  // the Search control that is actually visible. The shared focus trap can
  // only restore to whatever had focus on open, which is <body> when the
  // palette was opened with the keyboard shortcut.
  useEffect(() => {
    if (paletteOpen) {
      wasOpen.current = true
      return
    }
    if (!wasOpen.current) return
    wasOpen.current = false
    const compact = compactTriggerRef.current
    const target = compact && compact.getClientRects().length > 0 ? compact : desktopTriggerRef.current
    target?.focus()
  }, [paletteOpen])

  useEffect(() => {
    function onKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(true)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <header
      className="flex items-center gap-[14px] flex-shrink-0 px-4 sm:px-5 min-[769px]:px-7"
      style={{
        height: '64px',
        borderBottom: '1px solid var(--color-line)',
        background: 'var(--color-bg)',
      }}
    >
      {/* Hamburger — opens the off-canvas drawer (<lg only) */}
      <button
        type="button"
        onClick={() => dispatch(openMobileNav())}
        aria-label="Open navigation menu"
        className="min-[769px]:hidden flex items-center justify-center w-11 h-11 flex-shrink-0 rounded-[9px] border border-line-2 bg-[#141414] text-[#a3a3a3]"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>

      {/* Breadcrumb */}
      <div className="text-[12.5px] text-[#a3a3a3] truncate min-w-0">
        {detailMatch ? (
          <>
            <Link to="/analysis" className="hidden sm:inline text-[#a3a3a3] no-underline hover:underline">Analyses</Link>
            <span className="hidden sm:inline"> / </span>
            <b className="text-[#ededed] font-semibold" title={detailFilename || undefined}>{detailFilename || label}</b>
          </>
        ) : (
          <>
            <span className="hidden sm:inline">Workspace / </span>
            <b className="text-[#ededed] font-semibold">{label}</b>
          </>
        )}
      </div>

      {/* Search — full box on lg+, icon-only button below lg.
          ml-auto pushes the right-hand cluster to the edge. */}
      <button
        type="button"
        ref={desktopTriggerRef}
        onClick={() => setPaletteOpen(true)}
        className="hidden min-[769px]:flex items-center gap-[9px] text-muted text-[13px] ml-auto cursor-pointer"
        style={{
          width: '280px',
          height: '36px',
          padding: '0 12px',
          border: '1px solid var(--color-line-2)',
          borderRadius: '9px',
          background: '#121212',
        }}
      >
        {/* Search icon */}
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <span className="flex-1 truncate text-left">Search analyses by filename…</span>
        <kbd
          aria-hidden="true"
          className="text-[10.5px] text-muted px-[6px] py-[2px] rounded-[5px]"
          style={{
            marginLeft: 'auto',
            border: '1px solid var(--color-line-2)',
            background: '#1a1a1a',
            fontFamily: 'var(--font-sans)',
          }}
        >
          {mac ? '\u2318K' : 'Ctrl K'}
        </kbd>
      </button>

      {/* Collapsed search icon-button (<lg) */}
      <button
        type="button"
        ref={compactTriggerRef}
        onClick={() => setPaletteOpen(true)}
        aria-label="Search"
        className="min-[769px]:hidden flex items-center justify-center w-11 h-11 flex-shrink-0 rounded-[9px] border border-line-2 bg-[#121212] text-muted ml-auto"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" />
        </svg>
      </button>

      {/* New analysis button — label hidden on very small widths (icon-only) */}
      <button
        type="button"
        onClick={() => navigate('/upload')}
        aria-label="New analysis"
        title="New analysis"
        className="inline-flex items-center gap-[8px] font-semibold text-[13px] cursor-pointer h-11 min-[769px]:h-9"
        style={{
          borderRadius: '9px',
          border: '1px solid transparent',
          background: '#fafafa',
          color: '#0a0a0a',
          fontFamily: 'var(--font-sans)',
          flexShrink: 0,
        }}
      >
        <span className="inline-flex items-center gap-[8px] px-3 sm:px-4 h-full">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>New analysis</span>
        </span>
      </button>

      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </header>
  )
}
