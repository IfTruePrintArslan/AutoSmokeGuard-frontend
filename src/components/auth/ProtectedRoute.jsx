import { useDispatch, useSelector } from 'react-redux'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { bootstrap } from '../../features/auth/authSlice'
import ErrorState from '../ui/ErrorState'

export default function ProtectedRoute() {
  const location = useLocation()
  const dispatch = useDispatch()
  const access = useSelector((state) => state.auth.access)
  const bootstrapped = useSelector((state) => state.auth.bootstrapped)
  const user = useSelector((state) => state.auth.user)
  const sessionEnded = useSelector((state) => state.auth.sessionEnded)

  // Wait for the initial bootstrap() check (reading storage + verifying the
  // token against /api/me) before making a redirect decision — otherwise a
  // page refresh would bounce a valid session to /login for a split second.
  if (!bootstrapped) {
    return (
      <div className="flex items-center justify-center min-h-screen w-full bg-bg">
        <div className="flex flex-col items-center gap-3 text-text-2">
          <div className="w-7 h-7 rounded-full border-2 border-line-2 border-t-text animate-spin" />
          <span className="text-[12.5px]">Loading…</span>
        </div>
      </div>
    )
  }

  // A stored session with no stored profile that could not be verified.
  if (!user && access) {
    return (
      <ErrorState
        className="min-h-screen w-full bg-bg"
        message="We couldn't reach the server to check your session."
        onRetry={() => dispatch(bootstrap())}
      />
    )
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: location,
          ...(sessionEnded && { flash: 'Your session has ended. Please sign in again.' }),
        }}
      />
    )
  }

  return <Outlet />
}
