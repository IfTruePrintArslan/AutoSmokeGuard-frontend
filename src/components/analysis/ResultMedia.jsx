import { useCallback, useEffect, useRef, useState } from 'react'
import { mediaUrl } from '../../lib/api'

const VIEWS = [
  ['frame', 'Marked-up frame'],
  ['video', 'Original video'],
]

// The uploaded file, played as it is. A media element keeps its position here
// so that a re-signed URL or a switch between views resumes where it was.
// A media element reports a refused or unreachable file the same way as one it
// cannot decode, so ask the server which it was.
async function serverHasFile(src) {
  try {
    return (await fetch(src, { method: 'HEAD' })).ok
  } catch {
    return false
  }
}

function OriginalVideo({ url, filename, aspectRatio, positionRef, videoRef, onError }) {
  // { url, reason: 'format' | 'load' } for the source that failed.
  const [failure, setFailure] = useState(null)
  const fail = (reason) => {
    setFailure({ url, reason })
    onError(url)
  }
  const handleError = async (e) => {
    const code = e.currentTarget.error?.code
    if (code === 1) return // aborted by the browser itself
    if (code === 2) return fail('load')
    if (code === 3) return fail('format')
    fail((await serverHasFile(mediaUrl(url))) ? 'format' : 'load')
  }

  if (failure?.url === url) {
    return (
      <div role="alert" className="w-full h-[220px] flex flex-col items-center justify-center gap-3 px-6 text-center text-[12.5px] text-text-2 rounded-[10px] border border-line-2 bg-bg-2">
        {failure.reason === 'format' ? (
          <p>This video cannot be played in this browser. The marked-up frames still work.</p>
        ) : (
          <>
            <p>The video couldn&apos;t be loaded. Check your connection and try again.</p>
            <button type="button" className="btn btn-ghost max-md:min-h-[44px]" onClick={() => setFailure(null)}>
              Try again
            </button>
          </>
        )}
      </div>
    )
  }
  return (
    <video
      ref={videoRef}
      src={mediaUrl(url)}
      controls
      preload="metadata"
      playsInline
      aria-label={`Original video ${filename || ''}`.trim()}
      // The same box the marked-up frame occupies, so switching views does not
      // move the results below (and the size is known before metadata loads).
      style={{ aspectRatio }}
      className="block w-full max-h-[420px] object-contain rounded-[10px] border border-line-2 bg-bg-2"
      onError={handleError}
      onLoadedMetadata={(e) => {
        // No picture: the container opened but the codec is unsupported.
        if (!e.currentTarget.videoWidth) fail('format')
        else if (positionRef.current) e.currentTarget.currentTime = positionRef.current
      }}
      onTimeUpdate={(e) => { positionRef.current = e.currentTarget.currentTime }}
    />
  )
}

// The top of a result: the marked-up frame (passed as children) and, for
// videos, the original upload behind a switch so it adds no height to the page.
export default function ResultMedia({ media, seek, onMediaError, children }) {
  const url = media?.media_type === 'video' ? media.url : null
  const [view, setView] = useState('frame')
  const [seenSeek, setSeenSeek] = useState(seek)
  const positionRef = useRef(0)
  const videoRef = useRef(null)
  const rootRef = useRef(null)

  if (seek !== seenSeek) {
    setSeenSeek(seek)
    setView('video')
  }

  // Each picked time is applied once. A player that is not loaded yet picks it
  // up from positionRef, which then follows playback.
  useEffect(() => {
    if (!seek) return
    positionRef.current = seek.time
    if (videoRef.current?.readyState > 0) videoRef.current.currentTime = seek.time
    rootRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [seek])

  const reportError = useCallback((failed) => onMediaError(failed), [onMediaError])

  if (!url) return children

  return (
    <div ref={rootRef} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="group" aria-label="Preview type" className="flex gap-1 rounded-[9px] border border-line-2 p-[3px]">
          {VIEWS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              className={`rounded-[7px] border-none px-3 min-h-[30px] max-md:min-h-[44px] text-[12px] font-semibold cursor-pointer ${view === key ? 'bg-[#fafafa] text-[#0a0a0a]' : 'bg-transparent text-text-2'}`}
              onClick={() => setView(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {view === 'video' && (
          <p className="text-[12px] text-text-2">The file as uploaded, without smoke marks.</p>
        )}
      </div>
      {view === 'video' ? (
        <OriginalVideo url={url} filename={media.filename} aspectRatio={media.width > 0 && media.height > 0 ? media.width / media.height : 16 / 9} positionRef={positionRef} videoRef={videoRef} onError={reportError} />
      ) : (
        children
      )}
    </div>
  )
}
