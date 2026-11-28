// Metrics are only meaningful for finished runs; failed/in-flight rows carry
// placeholder zeros that would read as real results. Rows without a status
// (older payloads) are treated as finished.
export const isFinished = (row) => !row.status || row.status === 'done'
