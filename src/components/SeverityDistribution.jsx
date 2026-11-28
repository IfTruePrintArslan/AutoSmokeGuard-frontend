import { formatCount, formatCountFit } from '../lib/format'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'

/* ── Custom dark tooltip ── */
function CustomDonutTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null
  const item = payload[0]
  return (
    <div
      style={{
        background: '#1a1a1a',
        border: '1px solid #2e2e2e',
        borderRadius: '8px',
        padding: '8px 10px',
        fontFamily: 'var(--font)',
        fontSize: '12px',
        color: '#ededed',
      }}
    >
      <span style={{ color: item.payload.color, fontWeight: 600 }}>{item.payload.label}</span>
      {' · '}
      {formatCount(item.value)}
      {' · '}
      {item.payload.pct}%
    </div>
  )
}

// Fixed-size donut (pixel radii) so the centre label always has a known room
// to fit in, whatever the card's height or the magnitude of the total.
const DONUT_HEIGHT = 200
const DONUT_INNER = 60
const DONUT_OUTER = 86
const DONUT_INITIAL_DIMENSION = { width: 300, height: DONUT_HEIGHT }

// Shrink the centre figure as it gets longer so it stays inside the ring.
function centreFontSize(text) {
  if (text.length <= 5) return 26
  if (text.length <= 7) return 22
  return 18
}

// Reusable severity donut — driven entirely by props so it can render either
// the dashboard's 30-day `severity_distribution` or a single analysis's
// `severity_counts` (see lib/severity.js#severityCountsToDistribution).
export default function SeverityDistribution({
  data = [],
  total = 0,
  title = 'Severity distribution',
  subtitle = '',
  unitLabel = 'analyses',
  emptyLabel = 'No detections yet.',
  className = '',
}) {
  const hasData = total > 0 && data.some((entry) => entry.value > 0)
  const centreText = formatCountFit(total)

  return (
    <div className={`card flex flex-col min-h-0 overflow-hidden ${className}`}>
      {/* 1. Card header — never shrinks */}
      <div className="card-head shrink-0">
        <div>
          <h2>{title}</h2>
          {subtitle ? <div className="sub">{subtitle}</div> : null}
        </div>
      </div>

      {!hasData ? (
        <div className="flex-1 min-h-[112px] flex items-center justify-center text-[12.5px] text-muted px-[22px] py-6 text-center">
          {emptyLabel}
        </div>
      ) : (
        <>
          {/* 2. Donut area — fixed height, sits directly under the header
              (top-aligned) even when a parent stretches the card. */}
          <div
            className="shrink-0 relative px-[22px] pt-4"
            style={{ height: DONUT_HEIGHT + 16 }}
            role="img"
            aria-label={`${title}: ${data.map((e) => `${e.label} ${formatCount(e.value)}`).join(', ')}; ${formatCount(total)} ${unitLabel} in total`}
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={100} minHeight={100} initialDimension={DONUT_INITIAL_DIMENSION}>
              <PieChart accessibilityLayer={false}>
                <Pie
                  rootTabIndex={-1}
                  data={data}
                  cx="50%"
                  cy="50%"
                  innerRadius={DONUT_INNER}
                  outerRadius={DONUT_OUTER}
                  paddingAngle={2}
                  dataKey="value"
                  nameKey="label"
                  stroke="none"
                  startAngle={90}
                  endAngle={-270}
                >
                  {data.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<CustomDonutTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            {/* Center label — absolutely centered over the donut */}
            <div
              style={{
                position: 'absolute',
                top: `calc(50% + 8px)`,
                left: '50%',
                transform: 'translate(-50%, -50%)',
                textAlign: 'center',
                pointerEvents: 'none',
                lineHeight: 1.2,
              }}
            >
              <div
                title={formatCount(total)}
                style={{ fontSize: `${centreFontSize(centreText)}px`, fontWeight: 650, color: '#ededed', fontFamily: 'var(--font)', letterSpacing: '-.03em' }}
              >
                {centreText}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--color-muted)', fontFamily: 'var(--font)', maxWidth: DONUT_INNER * 2 - 12, margin: '0 auto' }}>{unitLabel}</div>
            </div>
          </div>

          {/* 3. Legend — single horizontal row, never shrinks */}
          <div className="shrink-0 w-full px-[22px] pb-4 pt-2 flex flex-wrap justify-between gap-x-2 gap-y-1.5">
            {data.map((entry) => (
              <div key={entry.key} className="flex items-center gap-[5px] min-w-0">
                <span
                  style={{ width: 8, height: 8, borderRadius: '50%', background: entry.color, flexShrink: 0 }}
                />
                <span style={{ fontSize: 11, color: '#9a9a9a', whiteSpace: 'nowrap' }}>{entry.label}</span>
                <b style={{ fontSize: 12, fontWeight: 600, color: '#ededed', whiteSpace: 'nowrap' }}>{formatCount(entry.value)}</b>
                <span style={{ fontSize: 11, color: 'var(--color-muted)', whiteSpace: 'nowrap' }}>· {entry.pct}%</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
