// A flat side view of the same truck. It stands in for the 3D scene when
// WebGL is not available and illustrates the sample report.
const PUFFS = [
  [292, 236, 9], [272, 232, 15], [246, 226, 23], [212, 214, 32], [172, 200, 42], [128, 184, 52], [78, 166, 60], [24, 146, 66],
  [232, 206, 22], [190, 180, 32], [146, 156, 40], [98, 132, 46], [46, 112, 48],
]

export default function TruckArt({ id, marks = false, className = '' }) {
  const u = (name) => `${id}-${name}`
  return (
    <svg className={`lp-art ${className}`} viewBox="0 0 900 340" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={u('puff')}>
          <stop offset="0" stopColor="#c9c6c0" stopOpacity="0.5" />
          <stop offset="0.6" stopColor="#9a9a9c" stopOpacity="0.2" />
          <stop offset="1" stopColor="#77797d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={u('body')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8b9098" />
          <stop offset="0.35" stopColor="#3d4147" />
          <stop offset="1" stopColor="#15171a" />
        </linearGradient>
        <linearGradient id={u('beam')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3df" stopOpacity="0.26" />
          <stop offset="1" stopColor="#fff3df" stopOpacity="0.03" />
        </linearGradient>
        <linearGradient id={u('head')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff3df" stopOpacity="0.4" />
          <stop offset="1" stopColor="#fff3df" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={u('pool')}>
          <stop offset="0" stopColor="#fff3df" stopOpacity="0.2" />
          <stop offset="1" stopColor="#fff3df" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M272-60h36L500 268H90Z" fill={`url(#${u('beam')})`} />
      <ellipse cx="300" cy="272" rx="280" ry="30" fill={`url(#${u('pool')})`} />
      <path d="M0 272H900" stroke="#3a3b3e" strokeWidth="1.5" />
      <path d="M40 306h110M230 306h110M420 306h110M610 306h110M800 306h90" stroke="#6b6b6b" strokeWidth="4" />
      <path d="M842 190 900 176V262L842 214Z" fill={`url(#${u('head')})`} />
      <g stroke="#d9dde3" strokeWidth="1.6" strokeLinejoin="round">
        <path
          d="M314 148H480L502 90Q506 84 514 83L584 80Q600 80 612 88L690 150 800 158Q830 162 836 172L842 196 840 226 826 234H786A50 50 0 0 0 688 234H474A50 50 0 0 0 376 234H330L314 224Z"
          fill={`url(#${u('body')})`}
        />
        <path d="M502 144 518 96H562V144ZM572 144V95L594 94 664 144Z" fill="#0d0f11" />
        <path d="M480 148V228M568 148V230M682 152 678 230" fill="none" opacity="0.45" />
        <path d="M478 148V104L440 148" fill="none" />
        {[425, 737].map((x) => (
          <g key={x}>
            <circle cx={x} cy="232" r="40" fill="#0b0c0d" />
            <circle cx={x} cy="232" r="25" fill="#24272b" />
            <path d={`M${x - 24} 232h48M${x - 12} 211l24 42M${x + 12} 211l-24 42`} opacity="0.6" />
          </g>
        ))}
      </g>
      <rect x="314" y="156" width="8" height="30" rx="2" fill="#a8322b" />
      <rect x="826" y="172" width="14" height="14" rx="3" fill="#fff6e6" />
      <path d="M300 236h40" stroke="#8b9098" strokeWidth="7" />
      {PUFFS.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r * 1.35} fill={`url(#${u('puff')})`} />)}
      {marks && (
        <g className="lp-art-marks" fill="none" strokeWidth="2.5">
          <rect className="m-box" x="300" y="68" width="554" height="212" rx="4" stroke="#ededed" />
          <path
            className="m-smoke"
            d="M300 244C270 262 210 262 150 250 90 240 10 232-20 190V80C20 50 80 70 130 100 190 130 260 190 300 230Z"
            stroke="var(--sev, #f87171)"
            fill="var(--sev, #f87171)"
            fillOpacity="0.16"
          />
        </g>
      )}
    </svg>
  )
}
