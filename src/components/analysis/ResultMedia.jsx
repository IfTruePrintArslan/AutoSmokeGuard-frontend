import { useCallback, useEffect, useRef, useState } from 'react'
import { mediaUrl } from '../../lib/api'

const VIEWS = [
  ['frame', 'Marked-up frame'],
  ['video', 'Original video'],
]

// The uploaded file, played as it is. A media element keeps its position here
// so that a re-signed URL or a switch between views resumes where it was.
function OriginalVideo({ url, filename, aspectRatio, positionRef, seek, onError }) {
  const videoRef = useRef(null)
  const [failedUrl, setFailedUrl] = useState(null)
  const fail = () => {
    setFailedUrl(url)
    onError(url)
  }

  // A time picked while the player is already loaded. Before that,
  // onLoadedMetadata applies the position.
  useEffect(() => {
    if (!seek) return
    positionRef.current = seek.time
    if (videoRef.current?.readyState > 0) videoRef.current.currentTime = seek.time
  }, [seek, positionRef])

  if (failedUrl === url) {
    return (
      <div className="w-full h-[220px] flex items-center justify-center px-6 text-center text-[12.5px] text-text-2 rounded-[10px] border border-line-2 bg-bg-2">
        This video cannot be played in this browser. The marked-up frames still work.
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
      onError={fail}
      onLoadedMetadata={(e) => {
        // No picture: the container opened but the codec is unsupported.
        if (!e.currentTarget.videoWidth) fail()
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
  const rootRef = useRef(null)

  if (seek !== seenSeek) {
    setSeenSeek(seek)
    setView('video')
  }

  useEffect(() => {
    if (seek) rootRef.current?.scrollIntoView?.({ block: 'nearest' })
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
        <OriginalVideo url={url} filename={media.filename} aspectRatio={media.width > 0 && media.height > 0 ? media.width / media.height : 16 / 9} positionRef={positionRef} seek={seek} onError={reportError} />
      ) : (
        children
      )}
    </div>
  )
}
