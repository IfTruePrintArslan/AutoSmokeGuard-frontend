import { count, PHOTO_TEST, TOTALS } from './trainingNumbers'

// Every model the app runs, in the order it works: one row each. `why` is what
// choosing it gives the product.
const STEPS = [
  {
    job: 'Find the vehicles.',
    name: 'YOLO11s',
    from: 'By Ultralytics. Ready-made.',
    why: 'Finds more vehicles, at a speed that suits video.',
  },
  {
    job: 'Take a second look for vehicles.',
    videosOnly: true,
    name: 'YOLO26-L',
    from: 'By Ultralytics. Ready-made.',
    why: 'Widens the view to tractors, machines and motorcycles seen from close by.',
    note: 'Trained on Objects365, a large public set of pictures.',
  },
  {
    job: 'Look at the picture in detail.',
    name: 'DINOv3 ViT-S/16',
    from: 'By Meta. Ready-made.',
    why: 'Gives our smoke models the eye of a recent vision model, trained by Meta on a huge number of pictures.',
    note: 'It turns the picture into features, numbers that describe what is in it.',
  },
  {
    job: 'Mark the smoke.',
    ours: true,
    name: 'Smoke map',
    from: 'Works on top of DINOv3.',
    data: `Trained on ${count(TOTALS.pictures)} pictures.`,
    why: `Built for exhaust smoke. It found the smoke in ${PHOTO_TEST.foundShare}% of our smoky test photos, ${count(PHOTO_TEST.found)} of ${count(PHOTO_TEST.smoky)}.`,
  },
  {
    job: 'Check how it moves.',
    ours: true,
    videosOnly: true,
    name: 'Motion reader',
    from: 'Also works on top of DINOv3.',
    data: `Trained on ${count(TOTALS.videos)} videos.`,
    why: 'Smoke moves and the road does not. Reading that movement brings out smoke that a single picture hardly shows.',
  },
  {
    job: 'Find the number plate.',
    name: 'YOLOv9-tiny plate detector',
    from: 'From open-image-models. Open source, ready-made.',
    why: 'Small and quick, and works without an internet connection.',
  },
  {
    job: 'Read the number plate.',
    name: 'CCT-S v2',
    from: 'From fast-plate-ocr. Open source, ready-made.',
    why: 'Reads plates from many countries and shows how sure it is, so you stay in control.',
  },
]

// The path from the clip to the report. `data-rise` lets `story.js` ease each
// row in on scroll; without it, or with reduced motion, every row is simply there.
export default function Models() {
  return (
    <section id="models" tabIndex={-1} className="lp-models" aria-labelledby="lp-models-title">
      <div className="lp-models-head">
        <h2 id="lp-models-title">Seven models, one answer.</h2>
        <p>
          What happens between your clip and the report, in order, and why we chose each model. We trained two of the
          seven ourselves.
        </p>
      </div>

      <div className="lp-path">
        <p className="lp-path-end lp-path-start">Your clip</p>
        <ol>
          {STEPS.map((s) => (
            <li key={s.name} data-rise className={s.ours ? 'is-ours' : undefined}>
              <div className="lp-path-row">
                <div>
                  <h3>{s.job}</h3>
                  {(s.ours || s.videosOnly) && (
                    <p className="lp-path-tags">
                      {s.ours && <span className="lp-tag-ours">Trained by us</span>}
                      {s.videosOnly && <span>For videos</span>}
                    </p>
                  )}
                </div>
                <div className="lp-path-model">
                  <p><b>{s.name}</b> <span>{s.from}</span></p>
                  {s.data && <p className="lp-path-data">{s.data}</p>}
                  <p className="lp-path-why"><strong>Why:</strong> {s.why}</p>
                  {s.note && <p>{s.note}</p>}
                </div>
              </div>
            </li>
          ))}
        </ol>
        <p className="lp-path-end lp-path-finish">The report</p>
      </div>

      <p className="lp-models-rules">
        Which vehicle the smoke belongs to, and whether it rates low, moderate or high, are decided by clear rules in our
        own code. Each job gets a model made for it, so every part can be improved on its own.
      </p>
    </section>
  )
}
