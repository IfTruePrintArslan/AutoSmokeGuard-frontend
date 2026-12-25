import { useState } from 'react'
import { mediaUrl } from '../../lib/api'

// Preview of the uploaded media while an analysis is still running. Images get
// a thumbnail, videos show their first frame. When the browser cannot display
// the file (for example an MPEG-4 Part 2 video), say so instead of leaving an
// empty box: the server decodes it regardless.
export default function MediaPreview({ media }) {
  const url = media?.url ? mediaUrl(media.url) : null
  const [failedUrl, setFailedUrl] = useState(null)
  const box = 'w-full max-w-[420px] h-[200px] rounded-[10px] border border-line-2 bg-bg-2'
  const kind = media?.media_type
  if (!url || (kind !== 'image' && kind !== 'video')) {
    return <div className="thumb" style={{ width: 120, height: 80 }} aria-hidden="true" />
  }
  if (failedUrl === url) {
    return (
      <div className={`${box} flex items-center justify-center px-6 text-center text-[12.5px] text-text-2`}>
        Preview not available in this browser. The analysis continues.
      </div>
    )
  }
  if (kind === 'image') {
    return (
      <img
        src={url}
        alt={`Preview of ${media.filename || 'uploaded image'}`}
        className={`${box} object-contain`}
        onError={() => setFailedUrl(url)}
      />
    )
  }
  return (
    <video
      src={`${url}#t=0.1`}
      preload="metadata"
      muted
      playsInline
      aria-label={`Preview of ${media.filename || 'uploaded video'}`}
      className={`${box} object-contain`}
      onError={() => setFailedUrl(url)}
      onLoadedMetadata={(e) => {
        if (!e.currentTarget.videoWidth) setFailedUrl(url)
      }}
    />
  )
}
