// Source: the backend README, third and fourth test together.
// 85 of the 93 smoky detections also name the right vehicle; the other 8 report the right smoke with "vehicle not identified".
const SMOKY_TOTAL = 113
const SMOKY_FOUND = 93
const CLEAN_TOTAL = 294
const CLEAN_FALSE = 4
const CLEAN_CLEARED = CLEAN_TOTAL - CLEAN_FALSE
const SMOKY_PERCENT = Math.round((SMOKY_FOUND / SMOKY_TOTAL) * 100)
const CLEAN_PERCENT = Math.round((CLEAN_CLEARED / CLEAN_TOTAL) * 100)

// One dot per test video, so the result can be seen instead of taken on trust.
// Filled dots are the right result in both graphs.
function Dots({ total, marked, columns, label, kind }) {
  const rows = Math.ceil(total / columns)
  return (
    <svg className={`lp-dots lp-dots-${kind}`} viewBox={`0 0 ${columns * 10} ${rows * 10}`} role="img" aria-label={label}>
      {Array.from({ length: total }, (_, i) => (
        <circle
          key={i}
          cx={(i % columns) * 10 + 5}
          cy={Math.floor(i / columns) * 10 + 5}
          r="3"
          className={i < marked ? 'is-on' : undefined}
        />
      ))}
    </svg>
  )
}

export default function Accuracy() {
  return (
    <section id="accuracy" tabIndex={-1} className="lp-accuracy" aria-labelledby="lp-accuracy-title">
      <h2 id="lp-accuracy-title">Proven on videos it had never seen.</h2>
      <p className="lp-claim">
        It found the smoke in{' '}
        <strong>
          {SMOKY_FOUND} of {SMOKY_TOTAL}
        </strong>{' '}
        smoky videos, and correctly cleared{' '}
        <strong>
          {CLEAN_CLEARED} of {CLEAN_TOTAL}
        </strong>{' '}
        clean ones. That is {SMOKY_PERCENT}% and {CLEAN_PERCENT}%.
      </p>
      <div className="lp-proof">
        <figure>
          <Dots
            total={SMOKY_TOTAL}
            marked={SMOKY_FOUND}
            columns={19}
            kind="found"
            label={`${SMOKY_TOTAL} dots, one per smoky video. ${SMOKY_FOUND} are filled.`}
          />
          <figcaption>Smoky videos. Filled: smoke found in the right place.</figcaption>
        </figure>
        <figure>
          <Dots
            total={CLEAN_TOTAL}
            marked={CLEAN_CLEARED}
            columns={42}
            kind="clear"
            label={`${CLEAN_TOTAL} dots, one per clean video. ${CLEAN_CLEARED} are filled.`}
          />
          <figcaption>Clean videos. Filled: correctly cleared.</figcaption>
        </figure>
      </div>
    </section>
  )
}
