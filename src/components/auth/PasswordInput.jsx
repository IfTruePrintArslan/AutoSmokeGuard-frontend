import { useState } from 'react'

const EyeIcon = ({ off }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {off && <path d="M4 4l16 16" />}
  </svg>
)

// Password field with a show/hide toggle. The input is never remounted, so
// focus and caret position survive a toggle; the button also ignores mouse
// focus-stealing for the same reason. `className` is applied to the input
// (it carries the bottom margin), so errors keep working as in other fields.
export default function PasswordInput({ className = '', ...props }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} className={`${className} pr-11`} />
      <button
        type="button"
        aria-pressed={visible}
        aria-label="Show password"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
        className="absolute top-[-1px] right-0 h-[44px] w-11 flex items-center justify-center rounded-[9px] text-text-2 hover:text-text outline-none focus-visible:ring-2 focus-visible:ring-[#fafafa]/60"
      >
        <EyeIcon off={visible} />
      </button>
    </div>
  )
}
