import { useEffect } from 'react'

export const APP_NAME = 'AutoSmokeGuard'

/** Sets document.title to "<title> · AutoSmokeGuard" (bare app name if no title). */
export default function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
  }, [title])
}
