const STATUS_LABELS = { pending: 'Pending', queued: 'Queued', running: 'Running', done: 'Done', failed: 'Failed' }
const STATUS_CLASS = { failed: 'sev-high', running: 'sev-mod', queued: 'sev-mod', pending: 'sev-mod' }

// Analysis lifecycle status pill (pending/queued/running/done/failed), shared
// by the History and Dashboard tables.
export default function StatusBadge({ status }) {
  const known = STATUS_LABELS[status]
  return (
    <span className={`sev ${STATUS_CLASS[status] || 'bg-[rgba(148,163,184,0.12)] text-text-2'}`}>
      <i className={STATUS_CLASS[status] ? '' : 'bg-muted'} />
      {known || status || '—'}
    </span>
  )
}
