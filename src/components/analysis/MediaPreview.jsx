import { mediaUrl } from '../../lib/api'

// Preview of the uploaded media while an analysis is still running. Images get
// a thumbnail, videos show their first frame, anything else a neutral tile.
export default function MediaPreview({ media }) {
  const url = media?.url ? mediaUrl(media.url) : null
  const box = 'w-full max-w-[420px] h-[200px] rounded-[10px] border border-line-2 bg-bg-2 object-contain'
  if (url && media.media_type === 'image') {
    return <img src={url} alt={`Preview of ${media.filename || 'uploaded image'}`} className={box} />
  }
  if (url && media.media_type === 'video') {
    return (
      <video
        src={`${url}#t=0.1`}
        preload="metadata"
        muted
        playsInline
        aria-label={`Preview of ${media.filename || 'uploaded video'}`}
        className={box}
      />
    )
  }
  return <div className="thumb" style={{ width: 120, height: 80 }} aria-hidden="true" />
}
