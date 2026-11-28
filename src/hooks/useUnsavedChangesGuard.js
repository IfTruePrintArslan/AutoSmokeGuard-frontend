import { useContext, useEffect } from 'react'
import { useBlocker, UNSAFE_DataRouterContext } from 'react-router-dom'

// `useBlocker` only works under a data router. Whether one is present never
// changes for the lifetime of a mounted tree, so choosing the hook once per
// render keeps the call order stable. Without a data router (plain
// <BrowserRouter> / <MemoryRouter>) only the beforeunload guard applies.
function useRouterBlocker(when) {
  const inDataRouter = useContext(UNSAFE_DataRouterContext) != null
  const useChosen = inDataRouter ? useBlocker : () => null
  return useChosen(({ currentLocation, nextLocation }) => (
    when && (
      currentLocation.pathname !== nextLocation.pathname
      || currentLocation.search !== nextLocation.search
    )
  ))
}

// Guards unsaved edits: blocks in-app navigation (returns a react-router
// blocker with state 'blocked' to drive a confirm dialog) and asks the browser
// to confirm reload/close while `dirty`.
export function useUnsavedChangesGuard(dirty) {
  const blocker = useRouterBlocker(dirty)

  useEffect(() => {
    if (!dirty) return undefined
    const onBeforeUnload = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  return blocker
}
