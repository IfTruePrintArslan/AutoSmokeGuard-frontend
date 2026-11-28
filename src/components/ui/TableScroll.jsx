import { useEffect, useRef, useState } from 'react'

// Scroll region for wide tables: edge shadows (the app's .scroll-x-affordance),
// keyboard focus, and the last column (row actions) pinned to the right edge
// so it is never scrolled away.
// Cells are a little tighter than the global default so History fits at 1280.
const PINNED_ACTIONS =
  '[&_th]:px-3 [&_td]:px-3 [&_th:first-child]:pl-[18px] [&_td:first-child]:pl-[18px] [&_th:last-child]:pr-[18px] [&_td:last-child]:pr-[18px] ' +
  '[&_th:last-child]:sticky [&_th:last-child]:right-0 [&_th:last-child]:z-[1] ' +
  '[&_td:last-child]:sticky [&_td:last-child]:right-0 [&_td:last-child]:z-[1] ' +
  '[&_td:last-child]:bg-surface [&_td:last-child]:shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.6)] ' +
  '[&_th:last-child]:shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.6)] ' +
  '[&_tr[data-clickable]:hover_td]:bg-[#191919]'

export default function TableScroll({ label, children, className = '' }) {
  const ref = useRef(null)
  const [overflowing, setOverflowing] = useState(false)

  // Tell people there is more to the side only when there actually is.
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const measure = () => setOverflowing(el.scrollWidth > el.clientWidth + 1)
    measure()
    window.addEventListener('resize', measure)
    let ro
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure)
      ro.observe(el)
      const table = el.firstElementChild
      if (table) ro.observe(table)
    }
    return () => {
      window.removeEventListener('resize', measure)
      ro?.disconnect()
    }
  }, [children])

  return (
    <>
      <div
        ref={ref}
        className={`scroll-x-affordance relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-text-3 ${PINNED_ACTIONS} ${className}`}
        role="region"
        aria-label={label}
        tabIndex={0}
      >
        {children}
      </div>
      {overflowing && (
        <p className="px-[18px] py-2 text-[11px] text-muted border-t border-line">
          Scroll sideways to see all columns.
        </p>
      )}
    </>
  )
}
