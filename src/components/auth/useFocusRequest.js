import { useCallback, useLayoutEffect, useRef, useState } from 'react'

// Focus management for the auth forms. `register(name)` is a ref callback for a
// field or the error summary; `focusNow(name)` focuses immediately (the target
// already exists, e.g. a client validation failure); `focusAfterRender(name)`
// waits for the next render (the target is only rendered once an error is set).
// The deferred focus runs in a layout effect so it happens in the same commit
// that mounts the target, before any observer (or paint) can see it unfocused.
export default function useFocusRequest() {
  const refs = useRef({})
  const [request, setRequest] = useState(null)

  useLayoutEffect(() => {
    if (request) refs.current[request.name]?.focus()
  }, [request])

  const register = useCallback((name) => (el) => { refs.current[name] = el }, [])
  const focusNow = useCallback((name) => refs.current[name]?.focus(), [])
  const focusAfterRender = useCallback((name) => setRequest({ name }), [])
  return { register, focusNow, focusAfterRender }
}

// First key of `order` that has a truthy entry in `errors`, or null.
export function firstInvalid(errors, order) {
  return order.find((k) => errors[k]) || null
}
