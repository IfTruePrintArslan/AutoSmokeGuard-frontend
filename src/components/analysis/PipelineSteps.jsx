import { PIPELINE_STEPS } from '../../lib/analysisStatus'

// Staged pipeline for a queued/running analysis: done steps are checked, the
// current step is highlighted, later steps are muted.
export default function PipelineSteps({ current }) {
  return (
    <ol className="flex flex-col gap-2.5 w-full max-w-[420px] text-left" aria-label="Analysis steps">
      {PIPELINE_STEPS.map((label, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo'
        return (
          <li
            key={label}
            aria-current={state === 'current' ? 'step' : undefined}
            className={`flex items-center gap-2.5 text-[13px] ${
              state === 'todo' ? 'text-muted' : state === 'current' ? 'text-text font-semibold' : 'text-text-2'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border text-[11px] ${
                state === 'done'
                  ? 'bg-[#fafafa] text-[#0a0a0a] border-transparent'
                  : state === 'current'
                    ? 'border-[#fafafa] text-text'
                    : 'border-line-2'
              }`}
            >
              {state === 'done' ? '✓' : state === 'current' ? '●' : ''}
            </span>
            <span>{label}</span>
            <span className="sr-only">{state === 'done' ? ' (done)' : state === 'current' ? ' (in progress)' : ' (waiting)'}</span>
          </li>
        )
      })}
    </ol>
  )
}
