const STATUS_LABELS = { pending: 'Pending', queued: 'Queued', running: 'Running', done: 'Done', failed: 'Failed', cancelled: 'Cancelled' }
// `cancelled` is deliberately absent here: a user cancel is not an error, so it
// takes the neutral muted pill rather than failed's red.
const STATUS_CLASS = { failed: 'sev-high', running: 'sev-mod', queued: 'sev-mod', pending: 'sev-mod' }

// Analysis lifecycle status pill (pending/queued/running/done/failed/cancelled), shared
// by the History and Dashboard tables.
export default function StatusBadge({ status }) {
  const known = STATUS_LABELS[status]
  return (
    <span className={`sev ${STATUS_CLASS[status] || 'bg-[rgba(148,163,184,0.12)] text-muted'}`}>
      <i className={STATUS_CLASS[status] ? '' : 'bg-muted'} />
      {known || status || '—'}
    </span>
  )
}
