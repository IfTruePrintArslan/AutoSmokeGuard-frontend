import { useCallback, useRef } from 'react'

// Media URLs from the API are signed and expire: `/media/<path>?exp=…&sig=…`,
// valid for 6–7 hours by default (backend common/media_signing.py). A page
// left open past that point still holds the old `<img src>`s, which the
// server now refuses with 403 — and an <img> cannot tell a 403 from any
// other load failure, nor attach credentials to try again.
//
// The cheap, correct recovery is to refetch the data the URL came from: the
// fresh response carries freshly signed URLs, React swaps the `src`, and the
// image loads. Pass the returned handler the URL that failed, e.g.
//   <img src={mediaUrl(url)} onError={() => onMediaError(url)} />
//
// Each distinct URL triggers at most ONE refetch. If the refetch hands back
// the very same URL, the link was not the problem (the file is gone, or the
// network is down), so its next failure is ignored — a broken image can
// never become a refetch loop. A genuinely expired URL is always replaced by
// a different one (its `exp` moves forward), which gets its own single try.
export default function useRefetchOnMediaError(refetch) {
  const triedRef = useRef(new Set())

  return useCallback(
    (url) => {
      if (!url || triedRef.current.has(url)) return
      triedRef.current.add(url)
      refetch()
    },
    [refetch]
  )
}
