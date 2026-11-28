import { useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { login } from '../features/auth/authSlice'
import AuthHero from '../components/auth/AuthHero'
import { validateEmail, validatePassword } from '../lib/validation'
import { splitServerErrors, throttleMessage } from '../lib/formErrors'
import useDocumentTitle from '../hooks/useDocumentTitle'

const inputCls = (hasError) =>
  `h-[42px] w-full border rounded-[9px] bg-surface flex items-center px-[14px] text-[13.5px] text-text font-[inherit] outline-none transition-[border-color] duration-150 placeholder:text-muted ${hasError ? 'border-[#f87171] mb-1.5 focus:border-[#f87171]' : 'border-line-2 mb-[18px] focus:border-line-2 focus:shadow-[0_0_0_2px_rgba(250,250,250,0.06)]'}`

export default function LoginPage() {
  useDocumentTitle('Sign in')
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const location = useLocation()
  const status = useSelector((state) => state.auth.status)

  // Fields the user has edited; untouched fields are only validated on submit so
  // blurring an empty autofocused field (e.g. by clicking a link) shows no error.
  const dirty = useRef({})
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [inlineError, setInlineError] = useState('')
  const [errors, setErrors] = useState({})

  const isPending = status === 'pending'
  const flash = location.state?.flash

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = {
      email: validateEmail(email),
      password: validatePassword(password, false),
    }
    if (nextErrors.email || nextErrors.password) {
      setErrors(nextErrors)
      return
    }
    setErrors({})
    setInlineError('')
    const result = await dispatch(login({ email: email.trim(), password }))
    if (login.fulfilled.match(result)) {
      const f = location.state?.from
      const from = f?.pathname ? `${f.pathname}${f.search || ''}${f.hash || ''}` : '/dashboard'
      navigate(from, { replace: true })
    } else {
      const { fieldErrors, inlineError: msg } = splitServerErrors(
        result.payload,
        ['email', 'password'],
        throttleMessage('Too many sign-in attempts.', result.payload)
      )
      setErrors((prev) => ({ ...prev, ...fieldErrors }))
      setInlineError(msg)
    }
  }

  return (
    <div className="flex flex-col md:flex-row min-h-screen w-full bg-bg">
      <AuthHero />

      <main className="flex-1 flex items-center justify-center px-6 py-10 sm:px-8">
        <div className="w-full max-w-[380px]">
          <h1 className="text-[24px] font-[660] tracking-[-0.02em]">Welcome back</h1>
          <p className="text-text-2 text-[13.5px] mt-[7px] mb-7">Sign in to analyze vehicle emissions.</p>

          {flash && (
            <p className="text-[12.5px] text-low bg-low-bg border border-low/20 rounded-[9px] px-3 py-2.5 mb-5">
              {flash}
            </p>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <label htmlFor="login-email" className="block text-[12.5px] font-[560] mb-[7px] text-[#d4d4d4]">Email</label>
            <input
              id="login-email"
              autoFocus
              type="email"
              className={inputCls(!!errors.email)}
              placeholder="hamza@transport.gov.pk"
              value={email}
              onChange={(e) => { dirty.current.email = true; setEmail(e.target.value); setInlineError(''); setErrors((prev) => ({ ...prev, email: '' })) }}
              onBlur={() => dirty.current.email && setErrors((prev) => ({ ...prev, email: validateEmail(email) }))}
              autoComplete="email"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
            />
            {errors.email && <p id="login-email-error" role="alert" className="text-[12px] text-[#f87171] mt-1.5 mb-3">{errors.email}</p>}

            <div className="flex items-center justify-between mb-[7px]">
              <label htmlFor="login-password" className="text-[12.5px] font-[560] text-[#d4d4d4]">Password</label>
              <Link to="/forgot-password" className="link text-[12px] font-medium">
                Forgot password?
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              className={inputCls(!!errors.password)}
              placeholder="••••••••••"
              value={password}
              onChange={(e) => { dirty.current.password = true; setPassword(e.target.value); setInlineError(''); setErrors((prev) => ({ ...prev, password: '' })) }}
              onBlur={() => dirty.current.password && setErrors((prev) => ({ ...prev, password: validatePassword(password, false) }))}
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'login-password-error' : undefined}
            />
            {errors.password && <p id="login-password-error" role="alert" className="text-[12px] text-[#f87171] mt-1.5 mb-3">{errors.password}</p>}

            {inlineError && <p role="alert" className="text-[12px] text-[#f87171] mb-3 -mt-2.5">{inlineError}</p>}

            <button
              type="submit"
              className="btn btn-pri w-full h-[42px] justify-center text-[13.5px] mt-1 disabled:opacity-60 disabled:cursor-not-allowed"
              disabled={isPending}
            >
              {isPending ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p className="text-center text-[12.5px] text-text-2 mt-6">
            New to AutoSmokeGuard?{' '}
            <Link to="/register" className="link">
              Create an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  )
}
