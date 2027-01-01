import { count, PHOTO_TEST, TOTALS } from './trainingNumbers'

// Every model the app runs, in the order it works: one row each. `why` is what
// choosing it gives the product.
const STEPS = [
  {
    job: 'Find the vehicles.',
    name: 'YOLO11s',
    from: 'By Ultralytics. Ready-made.',
    why: 'Spots cars, motorcycles, buses and trucks, fast enough for video.',
  },
  {
    job: 'Take a second look for vehicles.',
    videosOnly: true,
    name: 'YOLO26-L',
    from: 'By Ultralytics. Ready-made.',
    why: 'Also spots tractors, machines and motorcycles seen close up.',
    note: 'Trained on a large public set of pictures.',
  },
  {
    job: 'Look at the picture in detail.',
    name: 'DINOv3 ViT-S/16',
    from: 'By Meta. Ready-made.',
    why: 'Gives our smoke models a trained eye: Meta taught it on a huge number of pictures.',
    note: 'It picks out the fine details our smoke models need.',
  },
  {
    job: 'Mark the smoke.',
    ours: true,
    name: 'Smoke map',
    from: 'Builds on DINOv3.',
    data: `Trained on ${count(TOTALS.pictures)} pictures.`,
    why: `Built for exhaust smoke. It found the smoke in ${PHOTO_TEST.foundShare}% of our smoky test photos, ${count(PHOTO_TEST.found)} of ${count(PHOTO_TEST.smoky)}.`,
  },
  {
    job: 'Check how it moves.',
    ours: true,
    videosOnly: true,
    name: 'Motion reader',
    from: 'Also builds on DINOv3.',
    data: `Trained on ${count(TOTALS.videos)} videos.`,
    why: 'Smoke moves and the road does not. Reading that movement brings out smoke that a single picture hardly shows.',
  },
  {
    job: 'Find the number plate.',
    name: 'YOLOv9-tiny plate detector',
    from: 'From open-image-models. Ready-made and free to use.',
    why: 'Small and quick, and works without an internet connection.',
  },
  {
    job: 'Read the number plate.',
    name: 'CCT-S v2',
    from: 'From fast-plate-ocr. Ready-made and free to use.',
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
          A model is a computer program that has learned from examples. Here are the seven we use, in order, and why. We
          trained two of them ourselves.
        </p>
      </div>

      <div className="lp-path">
        <p className="lp-path-end lp-path-start">Your photo or video</p>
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
        Clear rules that we wrote decide which vehicle the smoke belongs to, and whether it is low, moderate or high. Each job gets a model made for it, so every part can be improved on its own.
      </p>
    </section>
  )
}
