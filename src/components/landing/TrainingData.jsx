import Field from './Field'
import SmokeJourney from './SmokeJourney'
import { count, PICTURES, TOTALS, VIDEOS } from './trainingNumbers'

const PICTURE_GROUPS = [
  { key: 'made', count: PICTURES.made },
  { key: 'smoke', count: TOTALS.realSmoke },
  { key: 'clean', count: PICTURES.clean },
]
const VIDEO_GROUPS = [
  { key: 'smoke', count: VIDEOS.smoky },
  { key: 'clean', count: VIDEOS.clean },
]

// Where a label's line meets the field: the middle of a small group, and a
// fixed spot inside the two large ones.
const MADE_AT = `${((PICTURES.made / TOTALS.pictures) * 50).toFixed(2)}%`
const SMOKE_AT = `${(((PICTURES.made + TOTALS.realSmoke * 0.3) / TOTALS.pictures) * 100).toFixed(2)}%`

export default function TrainingData() {
  return (
    <>
      <section id="data" tabIndex={-1} className="lp-data" aria-labelledby="lp-data-title">
        <h2 id="lp-data-title" data-in>What did it learn from?</h2>
        <p className="lp-claim" data-in>
          Mostly real pictures. Of the {count(TOTALS.pictures)} we trained it on,{' '}
          <strong>{TOTALS.realShare}% are real</strong>. The other{' '}
          <strong className="lp-made">{TOTALS.madeShare}% are real photos with smoke we made</strong> on a computer.
        </p>

        <div className="lp-pictures-run" data-run>
          <figure className="lp-pictures" data-build style={{ '--made-at': MADE_AT, '--smoke-at': SMOKE_AT }}>
            <Field
              groups={PICTURE_GROUPS}
              perRow={243}
              label={`${count(TOTALS.pictures)} squares, one per training picture: ${count(PICTURES.made)} with computer-made smoke, ${count(TOTALS.realSmoke)} with real smoke and ${count(PICTURES.clean)} without smoke.`}
            />
            <figcaption>
              <ul className="lp-key">
                <li className="is-made" data-with="0">
                  <b>{count(PICTURES.made)} with computer-made smoke</b>
                  <span>Made on a computer, put on a real photo</span>
                </li>
                <li className="is-smoke" data-with="1">
                  <b>{count(TOTALS.realSmoke)} with real exhaust smoke</b>
                  <span>{count(PICTURES.realPhotos)} photos and {count(PICTURES.realStills)} pictures taken from videos</span>
                </li>
                <li className="is-clean" data-with="2">
                  <b>{count(PICTURES.clean)} without smoke</b>
                  <span>Everyday traffic, and things that look like smoke, such as fog, dust and rain</span>
                </li>
              </ul>
              <p>
                Each square is one picture. Of the {count(TOTALS.smoky)} with smoke, {TOTALS.smokyRealShare}% are real
                and {TOTALS.smokyMadeShare}% are computer-made.
              </p>
            </figcaption>
          </figure>
        </div>

        <div className="lp-videos">
          <div>
            <h3 data-in>{count(TOTALS.videos)} videos, all of them real</h3>
            <p data-in>
              They taught it how smoke moves. Computer-made smoke was only ever put on pictures, never on a video. The{' '}
              {count(TOTALS.testClips)} videos we tested it on were never used to teach it, and they are all real too.
            </p>
          </div>
          <figure data-run data-build>
            <Field
              groups={VIDEO_GROUPS}
              perRow={58}
              label={`${count(TOTALS.videos)} squares, one per training video: ${count(VIDEOS.smoky)} with smoke and ${count(VIDEOS.clean)} without.`}
            />
            <figcaption>
              <ul className="lp-key">
                <li className="is-smoke" data-with="0"><b>{count(VIDEOS.smoky)} with smoke</b></li>
                <li className="is-clean" data-with="1"><b>{count(VIDEOS.clean)} without smoke</b></li>
              </ul>
            </figcaption>
          </figure>
        </div>
      </section>
      <SmokeJourney />
    </>
  )
}
