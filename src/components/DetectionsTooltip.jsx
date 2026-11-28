/* Tooltip for the dashboard detections chart. */
export default function DetectionsTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null
  const det = payload.find((p) => p.dataKey === 'detections')
  const hi = payload.find((p) => p.dataKey === 'high')
  return (
    <div
      style={{
        background: '#1a1a1a',
        border: '1px solid #2e2e2e',
        borderRadius: '8px',
        padding: '8px 10px',
        fontFamily: 'var(--font)',
        minWidth: '130px',
      }}
    >
      <div style={{ fontSize: '11px', color: '#a3a3a3', fontWeight: 600, marginBottom: '5px' }}>
        {label}
      </div>
      {det && (
        <div style={{ fontSize: '12px', color: '#ededed' }}>
          {det.value} vehicle detection{det.value === 1 ? '' : 's'}
        </div>
      )}
      {hi && (
        <div style={{ fontSize: '12px', color: '#f87171' }}>
          {hi.value} with high-severity smoke
        </div>
      )}
    </div>
  )
}
