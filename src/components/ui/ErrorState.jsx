// Props: title (optional heading), message (what happened, plain language),
// details (optional raw technical text, tucked behind a toggle), onRetry.
export default function ErrorState({
  title,
  message = 'Something went wrong.',
  details,
  onRetry,
  className = '',
}) {
  const showDetails = typeof details === 'string' && details.trim() !== '' && details !== message
  return (
    <div role="alert" className={`flex flex-col items-center justify-center text-center py-14 px-6 ${className}`}>
      <div className="w-11 h-11 rounded-full bg-high-bg text-high flex items-center justify-center mb-4">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <line x1="12" y1="8" x2="12" y2="13" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      </div>
      {title && <h2 className="text-[15px] font-semibold text-text mb-1.5">{title}</h2>}
      <p className="text-[13px] text-text-2 max-w-[380px] leading-relaxed">{message}</p>
      {showDetails && (
        <details className="mt-3 max-w-[380px] text-[12px] text-muted">
          <summary className="cursor-pointer select-none rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fafafa]">
            Details
          </summary>
          <p className="mt-1.5 break-words mono">{details}</p>
        </details>
      )}
      {onRetry && (
        <button type="button" className="btn btn-ghost mt-4 max-sm:h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fafafa]" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}
