import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import { confirmPasswordReset } from '../features/auth/authSlice'
import AuthLayout from '../components/auth/AuthLayout'
import PasswordInput from '../components/auth/PasswordInput'
import useFocusRequest, { firstInvalid } from '../components/auth/useFocusRequest'
import { validatePassword, validateConfirm } from '../lib/validation'
import { splitServerErrors, throttleMessage } from '../lib/formErrors'
import { isInvalidTokenPayload, validateResetToken } from '../lib/passwordReset'
import useDocumentTitle from '../hooks/useDocumentTitle'

const inputCls = (hasError) =>
  `h-[42px] w-full border rounded-[9px] bg-surface flex items-center px-[14px] text-[13.5px] text-text font-[inherit] outline-none transition-[border-color] duration-150 placeholder:text-muted ${hasError ? 'border-[#f87171] mb-1.5 focus:border-[#f87171]' : 'border-line-2 mb-[18px] focus:border-line-2 focus:shadow-[0_0_0_2px_rgba(250,250,250,0.06)]'}`

export default function ResetPasswordPage() {
  useDocumentTitle('Set new password')
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const status = useSelector((state) => state.auth.status)

  // Fields the user has edited; untouched fields are only validated on submit so
  // blurring an empty autofocused field (e.g. by clicking a link) shows no error.
  const dirty = useRef({})
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [inlineError, setInlineError] = useState('')
  const [errors, setErrors] = useState({})

  const focus = useFocusRequest()
  const { focusAfterRender } = focus
  // 'checking' while the link is pre-checked, 'valid' / 'unknown' show the form
  // ('unknown' = the pre-check could not answer, e.g. an older backend), and
  // 'invalid' replaces the form with a recovery panel.
  const [linkState, setLinkState] = useState(token ? 'checking' : 'invalid')

  useEffect(() => {
    if (!token) return undefined
    let cancelled = false
    validateResetToken(token).then((result) => {
      if (cancelled) return
      setLinkState(result)
      if (result === 'invalid') focusAfterRender('heading')
    })
    return () => { cancelled = true }
  }, [token, focusAfterRender])

  const isPending = status === 'pending'

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = {
      password: validatePassword(password, true),
      confirm: validateConfirm(password, confirm),
    }
    if (nextErrors.password || nextErrors.confirm) {
      setErrors(nextErrors)
      focus.focusNow(firstInvalid(nextErrors, ['password', 'confirm']))
      return
    }
    setErrors({})
    setInlineError('')
    const result = await dispatch(confirmPasswordReset({ token, password }))
    if (confirmPasswordReset.fulfilled.match(result)) {
      navigate('/login', {
        replace: true,
        state: { flash: 'Your password has been reset. Please sign in.' },
      })
    } else {
      if (isInvalidTokenPayload(result.payload)) {
        setLinkState('invalid')
        focus.focusAfterRender('heading')
        return
      }
      const { fieldErrors, inlineError: msg } = splitServerErrors(
        result.payload,
        ['password', 'token'],
        throttleMessage('Too many attempts.', result.payload)
      )
      setErrors((prev) => ({ ...prev, password: fieldErrors.password || prev.password }))
      setInlineError(fieldErrors.token || msg)
      focus.focusAfterRender(fieldErrors.password ? 'password' : 'summary')
    }
  }

  return (
    <AuthLayout>
      {linkState === 'invalid' ? (
        <>
          <h1 tabIndex={-1} ref={focus.register('heading')} className="text-[24px] font-[660] tracking-[-0.02em] outline-none">
            This link is invalid or has expired
          </h1>
          <p role="alert" className="text-text-2 text-[13.5px] mt-[7px] mb-7">
            {token
              ? 'Request a new link to set your password.'
              : 'This link is missing a reset token. Request a new link to set your password.'}
          </p>
          <Link to="/forgot-password" className="btn btn-pri w-full h-[42px] justify-center text-[13.5px]">
            Request a new link
          </Link>
        </>
      ) : linkState === 'checking' ? (
        <>
          <h1 className="text-[24px] font-[660] tracking-[-0.02em]">Set a new password</h1>
          <p className="text-text-2 text-[13.5px] mt-[7px] mb-7" role="status">Checking your link…</p>
        </>
      ) : (
        <>
          <h1 className="text-[24px] font-[660] tracking-[-0.02em]">Set a new password</h1>
          <p className="text-text-2 text-[13.5px] mt-[7px] mb-7">
            Choose a new password for your account.
          </p>

          <form onSubmit={handleSubmit} noValidate>
            <label htmlFor="reset-password" className="block text-[12.5px] font-[560] mb-[7px] text-[#d4d4d4]">
              New password
            </label>
            <PasswordInput
              id="reset-password"
              autoFocus
              ref={focus.register('password')}
              className={inputCls(!!errors.password)}
              value={password}
              onChange={(e) => { dirty.current.password = true; setPassword(e.target.value); setInlineError(''); setErrors((prev) => ({ ...prev, password: '' })) }}
              onBlur={() => dirty.current.password && setErrors((prev) => ({ ...prev, password: validatePassword(password, true) }))}
              autoComplete="new-password"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'reset-password-error' : undefined}
            />
            {errors.password && <p id="reset-password-error" role="alert" className="text-[12px] text-[#f87171] mt-1.5 mb-3">{errors.password}</p>}

            <label htmlFor="reset-confirm" className="block text-[12.5px] font-[560] mb-[7px] text-[#d4d4d4]">
              Confirm new password
            </label>
            <PasswordInput
              id="reset-confirm"
              ref={focus.register('confirm')}
              className={inputCls(!!errors.confirm)}
              value={confirm}
              onChange={(e) => { dirty.current.confirm = true; setConfirm(e.target.value); setInlineError(''); setErrors((prev) => ({ ...prev, confirm: '' })) }}
              onBlur={() => dirty.current.confirm && setErrors((prev) => ({ ...prev, confirm: validateConfirm(password, confirm) }))}
              autoComplete="new-password"
              aria-invalid={!!errors.confirm}
              aria-describedby={errors.confirm ? 'reset-confirm-error' : undefined}
            />
            {errors.confirm && <p id="reset-confirm-error" role="alert" className="text-[12px] text-[#f87171] mt-1.5 mb-3">{errors.confirm}</p>}

            {inlineError && <p role="alert" tabIndex={-1} ref={focus.register('summary')} className="text-[12px] text-[#f87171] mb-3 -mt-2.5 outline-none">{inlineError}</p>}

            <button
              type="submit"
              className="btn btn-pri w-full h-[42px] justify-center text-[13.5px] mt-1 disabled:opacity-60 disabled:cursor-not-allowed"
              disabled={isPending}
            >
              {isPending ? 'Resetting…' : 'Reset password'}
            </button>
          </form>

        </>
      )}

      <p className="text-center text-[12.5px] text-text-2 mt-6">
        Remember your password?{' '}
        <Link to="/login" className="link">Sign in</Link>
      </p>
    </AuthLayout>
  )
}
