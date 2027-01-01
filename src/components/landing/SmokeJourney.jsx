import { count, PICTURES } from './trainingNumbers'
import TruckArt from './TruckArt'

const STAGES = [
  {
    key: 'photo',
    title: 'Start with a real photo.',
    text: 'We pick a photo of a real road, with no smoke in it.',
  },
  {
    key: 'smoke',
    title: 'Make the smoke.',
    text: 'The smoke is simulated and rendered in Blender, a 3D program. What comes out is a transparent cloud on its own.',
  },
  {
    key: 'blend',
    title: 'Put them together.',
    text: 'The smoke is fitted to a vehicle, matched to the light of the scene and blended into the photo.',
  },
  {
    key: 'label',
    title: 'Mark the smoke, exactly.',
    text: 'We made the smoke, so we know where it is without drawing around it by hand. The model also saw the photo without it, so it learned the smoke and not the scene.',
  },
]

// How one synthetic picture is made. On a wide screen the four steps share the
// page's 3D scene, which `story.js` holds in a frame beside the text. In every
// other case (phone, reduced motion, no WebGL) each step shows the same drawing
// one stage further on. The plain version is the default in the CSS.
export default function SmokeJourney() {
  return (
    <section className="lp-journey" aria-labelledby="lp-journey-title">
      <div className="lp-journey-head">
        <h2 id="lp-journey-title">How we made the smoke.</h2>
        <p>
          This is how each of the {count(PICTURES.made)} synthetic pictures came to be. The scene here is an
          illustration, not one of the training pictures.
        </p>
      </div>
      <ol>
        {STAGES.map((s) => (
          <li key={s.key} data-journey-step={s.key} className="lp-made-step">
            <div className="lp-made-pin">
              <div className="lp-made-art"><TruckArt id={`made-${s.key}`} stage={s.key} /><span className="lp-drawn" aria-hidden="true">Illustration</span></div>
              <div data-copy className="lp-made-copy">
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
