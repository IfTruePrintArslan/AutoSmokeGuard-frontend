import { useEffect, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useLocation } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { dismissToast } from '../../features/ui/uiSlice'

const VARIANT_CLASS = {
  success: 'border-low/40',
  error: 'border-high/40',
  info: 'border-line-2',
}

const NAV_GRACE_MS = 500

function ToastItem({ toast }) {
  const dispatch = useDispatch()
  const { pathname } = useLocation()
  // The page this toast belongs to. A toast raised right before a navigation
  // (e.g. "Started 3 analyses." then navigate('/analysis')) is meant for the
  // destination, and the router can commit the new route a beat after the
  // toast mounts, so a path change inside NAV_GRACE_MS re-homes the toast
  // instead of dismissing it. Anything older is left behind by the navigation.
  const [originPath, setOriginPath] = useState(pathname)
  const mountedAt = useRef(0)
  const [paused, setPaused] = useState(false)
  const hovered = useRef(false)
  const focused = useRef(false)
  const remaining = useRef(toast.duration || 4000)

  useEffect(() => {
    mountedAt.current = Date.now()
  }, [])

  // Errors stay until dismissed (the close button); success/info auto-dismiss.
  const sticky = toast.variant === 'error'

  useEffect(() => {
    if (paused || sticky) return undefined
    const startedAt = Date.now()
    const id = setTimeout(() => dispatch(dismissToast(toast.id)), remaining.current)
    return () => {
      clearTimeout(id)
      remaining.current = Math.max(remaining.current - (Date.now() - startedAt), 1000)
    }
  }, [toast.id, paused, sticky, dispatch])

  useEffect(() => {
    if (pathname === originPath) return
    if (Date.now() - mountedAt.current < NAV_GRACE_MS) setOriginPath(pathname)
    else if (!sticky) dispatch(dismissToast(toast.id))
  }, [pathname, originPath, toast.id, sticky, dispatch])

  const sync = () => setPaused(hovered.current || focused.current)

  return (
    <div
      role={sticky ? 'alert' : 'status'}
      onMouseEnter={() => { hovered.current = true; sync() }}
      onMouseLeave={() => { hovered.current = false; sync() }}
      onFocus={() => { focused.current = true; sync() }}
      onBlur={() => { focused.current = false; sync() }}
      className={`card pointer-events-auto px-4 py-3 text-[13px] text-text shadow-[0_10px_30px_rgba(0,0,0,0.5)] flex items-center gap-3 min-w-[240px] max-w-[380px] ${VARIANT_CLASS[toast.variant] || VARIANT_CLASS.info}`}
    >
      <span className="flex-1 leading-snug">{toast.message}</span>
      <button
        type="button"
        aria-label="Dismiss notification"
        className="text-muted hover:text-text bg-transparent border-none cursor-pointer text-[16px] leading-none -my-2 -mr-2 w-11 h-11 min-[769px]:w-8 min-[769px]:h-8 flex items-center justify-center rounded-[7px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#fafafa]"
        onClick={() => dispatch(dismissToast(toast.id))}
      >
        ×
      </button>
    </div>
  )
}

export default function Toaster() {
  const toasts = useSelector((s) => s.ui.toasts)
  if (!toasts.length) return null
  // Bottom-centre (not bottom-right): the right edge is where table action
  // columns (View, Download, Delete) live. The wrapper ignores the pointer so
  // only the toast cards themselves can intercept clicks.
  return createPortal(
    <div className="pointer-events-none fixed bottom-6 inset-x-4 z-[200] flex flex-col items-center gap-2 min-[769px]:inset-x-auto min-[769px]:left-1/2 min-[769px]:-translate-x-1/2 min-[769px]:items-stretch">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} />
      ))}
    </div>,
    document.body
  )
}
