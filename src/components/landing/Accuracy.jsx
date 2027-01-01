// One dot per test video, so the result can be seen instead of taken on trust.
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
      <h2 id="lp-accuracy-title">How well does it work?</h2>
      <p className="lp-claim">
        In our final tests on clips the model had never seen, it found the smoke on the right vehicle in{' '}
        <strong>93 of 113</strong> smoky videos, and raised a false alarm on <strong>4 of 294</strong> clean ones.
      </p>
      <div className="lp-proof">
        <figure>
          <Dots total={113} marked={93} columns={19} kind="found" label="113 dots, one per smoky video. 93 are filled." />
          <figcaption>Smoky videos. Filled: smoke found on the right vehicle.</figcaption>
        </figure>
        <figure>
          <Dots total={294} marked={4} columns={42} kind="false" label="294 dots, one per clean video. 4 are filled." />
          <figcaption>Clean videos. Filled: false alarm.</figcaption>
        </figure>
      </div>
      <div className="lp-limits">
        <h3>What it cannot do yet</h3>
        <p>
          Thin or very short smoke is still hard: it misses about half of it on ordinary roads. It marks smoke, it does
          not measure emissions, so a person should check the result.
        </p>
      </div>
    </section>
  )
}
