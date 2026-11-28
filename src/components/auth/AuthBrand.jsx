// Logo mark + wordmark, shared by the desktop hero panel and the mobile header.
export default function AuthBrand({ className = '' }) {
  return (
    <div className={`flex items-center gap-[11px] ${className}`}>
      <div className="w-[34px] h-[34px] rounded-[10px] bg-[#fafafa] flex items-center justify-center flex-shrink-0">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2 4 5.5v5.2c0 4.9 3.4 9.5 8 10.8 4.6-1.3 8-5.9 8-10.8V5.5z" />
          <path d="m9 12 2 2 4-4.5" />
        </svg>
      </div>
      <div className="font-bold text-[15px] tracking-[-0.02em]">
        AutoSmoke<span className="text-text-2">Guard</span>
      </div>
    </div>
  )
}
