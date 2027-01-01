// A flat side view of the same truck. It stands in for the 3D scene when
// WebGL is not available and illustrates the sample report.
const PUFFS = [
  [292, 236, 9], [272, 232, 15], [246, 226, 23], [212, 214, 32], [172, 200, 42], [128, 184, 52], [78, 166, 60], [24, 146, 66],
  [232, 206, 22], [190, 180, 32], [146, 156, 40], [98, 132, 46], [46, 112, 48],
]

const OUTLINE = 'M294 232C284 242 268 240 256 247 240 257 224 252 208 256 190 262 176 254 158 255 138 258 126 246 108 246 90 247 84 234 66 232 46 232 42 218 28 212 10 204 18 188 8 176-2 160 14 148 14 132 16 114 34 116 44 104 56 90 72 100 88 96 106 92 114 108 130 110 148 110 154 128 170 134 188 138 192 152 208 158 224 164 228 178 244 186 262 194 280 210 294 232Z'

// The smoke on its own, as it looks in a 3D program: a floor grid, the box the
// simulation runs in, and the puffs as wire spheres.
function Workspace({ smoke }) {
  return (
    <g fill="none">
      <g stroke="#4a4e55" strokeWidth="1.2">
        {[238, 254, 276, 306].map((y) => <path key={y} d={`M-200 ${y}H1100`} />)}
        {Array.from({ length: 17 }, (_, i) => <path key={i} d={`M${130 + i * 40} 226L${-510 + i * 120} 340`} />)}
      </g>
      <g className="lp-wire" strokeWidth="1.6">
        {PUFFS.map(([x, y, r]) => (
          <g key={`${x}-${y}`} transform={`translate(${x + 300} ${y})`}>
            <circle r={r} fill={smoke} />
            <circle r={r} />
            <ellipse rx={r} ry={r * 0.34} opacity="0.6" />
            <ellipse rx={r * 0.34} ry={r} opacity="0.6" />
          </g>
        ))}
      </g>
      <path className="lp-wire" strokeWidth="2" d="M236 54H622V290H236ZM300 30H676V250H300ZM236 54 300 30M622 54 676 30M622 290 676 250M236 290 300 250" />
    </g>
  )
}

// `stage` shows one step of how a synthetic picture is made; without it, this
// is the truck with its smoke.
export default function TruckArt({ id, marks = false, className = '', stage = 'all' }) {
  const u = (name) => `${id}-${name}`
  return (
    <svg className={`lp-art ${className}`} viewBox={stage === 'all' ? '0 0 900 340' : '-56 -74 950 424'} aria-hidden="true" focusable="false">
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
      {stage === 'smoke' ? <Workspace smoke={`url(#${u('puff')})`} /> : <>
      <path d="M272-60h36L500 268H90Z" fill={`url(#${u('beam')})`} />
      <ellipse cx="300" cy="272" rx="280" ry="30" fill={`url(#${u('pool')})`} />
      <path d="M0 272H900" stroke="#3a3b3e" strokeWidth="1.5" />
      <path d="M40 306h110M230 306h110M420 306h110M610 306h110M800 306h90" stroke="#6b6b6b" strokeWidth="4" />
      <path d="M854 152 900 142V262L854 190Z" fill={`url(#${u('head')})`} />
      <g stroke="#d9dde3" strokeWidth="1.6" strokeLinejoin="round">
        {/* bed, then cabin and bonnet: x runs 100 units per metre, the road is at 272 */}
        <path d="M302 130H494V210H466A62 62 0 0 0 346 210H316L304 198Z" fill={`url(#${u('body')})`} />
        <path
          d="M506 130 516 72Q518 65 528 64L612 63Q632 64 642 74L686 128 840 130Q852 132 854 144V200L842 210H812A62 62 0 0 0 690 210H506Z"
          fill={`url(#${u('body')})`}
        />
        <path d="M520 122 528 76 572 74V122ZM580 122V74L618 74Q628 75 634 82L668 122Z" fill="#0d0f11" />
        <path d="M576 130V204L516 204V130M678 132V190L672 204H576" fill="none" opacity="0.45" />
        <path d="M312 130V119H484V130M398 119V130" fill="none" />
        {[406, 751].map((x) => (
          <g key={x}>
            <circle cx={x} cy="222" r="50" fill="#0b0c0d" />
            <circle cx={x} cy="222" r="40" fill="none" opacity="0.35" />
            <circle cx={x} cy="222" r="29" fill="#24272b" />
            <path d={`M${x - 28} 222h56M${x - 14} 198l28 48M${x + 14} 198l-28 48`} opacity="0.6" />
          </g>
        ))}
        <path d="M842 186H862V210L848 216H826" fill="#2a2d31" />
        <path d="M660 100h14v22h-14z" fill="#2a2d31" />
      </g>
      <rect x="302" y="134" width="8" height="42" rx="2" fill="#a8322b" />
      <rect x="842" y="146" width="12" height="12" rx="2" fill="#fff6e6" />
      <path d="M294 225h44" stroke="#8b9098" strokeWidth="7" />
      {stage !== 'photo' && PUFFS.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r * 1.35} fill={`url(#${u('puff')})`} />)}
      </>}
      {stage === 'label' && <path className="lp-label" d={OUTLINE} strokeWidth="3.5" />}
      {marks && (
        <g className="lp-art-marks" fill="none" strokeWidth="2.5">
          <rect className="m-box" x="290" y="54" width="582" height="226" rx="4" stroke="#ededed" />
          <path
            className="m-smoke"
            d={OUTLINE}
            stroke="var(--sev, #f87171)"
            fill="var(--sev, #f87171)"
            fillOpacity="0.16"
          />
        </g>
      )}
    </svg>
  )
}
