import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useSelector } from 'react-redux'
import AuthBrand from '../components/auth/AuthBrand'
import Accuracy from '../components/landing/Accuracy'
import Models from '../components/landing/Models'
import Results from '../components/landing/Results'
import Stage from '../components/landing/Stage'
import TrainingData from '../components/landing/TrainingData'
import { startStory } from '../components/landing/story'
import useDocumentTitle from '../hooks/useDocumentTitle'
import useMediaQuery from '../hooks/useMediaQuery'
import '../components/landing/landing.css'

function Actions({ signedIn }) {
  return (
    <div className="lp-actions">
      {signedIn ? (
        <Link to="/dashboard" className="lp-btn lp-btn-main">Open dashboard</Link>
      ) : (
        <>
          <Link to="/login" className="lp-btn lp-btn-main">Log in</Link>
          <Link to="/register" className="lp-btn lp-btn-quiet">Create account</Link>
        </>
      )}
    </div>
  )
}

// A pinned scene: the text holds still while the picture behind it plays.
function Step({ id, side, title, children }) {
  return (
    <section id={id} tabIndex={id ? -1 : undefined} data-step className={`lp-step lp-step-${side}`}>
      <div className="lp-pin">
        <div data-copy className="lp-copy">
          <h2>{title}</h2>
          {children}
        </div>
      </div>
    </section>
  )
}

export default function LandingPage() {
  useDocumentTitle()
  const signedIn = useSelector((state) => Boolean(state.auth.user))
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const rootRef = useRef(null)

  useLayoutEffect(() => startStory(rootRef.current, { reduced }), [reduced])
  // The next page starts at its own top, not at this page's scroll offset.
  useLayoutEffect(() => () => { document.documentElement.scrollTop = 0 }, [])

  return (
    <div ref={rootRef} className={`lp ${reduced ? 'lp-still' : 'lp-moving'}`}>
      <a href="#main" className="lp-skip">Skip to main content</a>
      <Stage />
      <div className="lp-progress" aria-hidden="true"><i data-progress /></div>

      <header className="lp-top">
        <a href="#main" className="lp-home" aria-label="AutoSmokeGuard, back to top"><AuthBrand /></a>
        <nav aria-label="On this page">
          <a href="#how">How it works</a>
          <a href="#result">What you get</a>
          <a href="#data">Training data</a>
          <a href="#accuracy">Accuracy</a>
        </nav>
        <Link to={signedIn ? '/dashboard' : '/login'} className="lp-top-action">
          {signedIn ? 'Dashboard' : 'Log in'}
        </Link>
      </header>

      <main id="main" tabIndex={-1}>
        <section data-step className="lp-hero">
          <div data-copy className="lp-hero-copy">
            <h1>
              <span><i>See the smoke.</i></span>{' '}
              <span><i>Know the vehicle.</i></span>
            </h1>
            <p>
              Upload a photo or video of traffic. AutoSmokeGuard finds the exhaust smoke and shows which vehicle it
              came from.
            </p>
            <Actions signedIn={signedIn} />
          </div>
        </section>

        <Step id="how" side="right" title="First, find the vehicle.">
          <p>Your file is searched for cars, motorcycles, buses and trucks. Each one it finds gets its own box.</p>
        </Step>

        <Step side="top" title="Then, find its smoke.">
          <p>
            Exhaust smoke is outlined and linked to the vehicle it came from. If the owner is not clear, the result says
            so.
          </p>
        </Step>

        <Step side="top" title="How heavy is it?">
          <p>Every smoky vehicle gets a rating, from a thin haze to a dark cloud.</p>
          <ol className="lp-ladder" data-ladder data-level="low">
            <li data-sev="low">Low</li>
            <li data-sev="moderate">Moderate</li>
            <li data-sev="high">High</li>
          </ol>
        </Step>

        <Step side="left" title="Read the plate.">
          <p>When the number plate is legible, it is read and added to the result. When it is not, it is left out.</p>
        </Step>

        <section data-step className="lp-turn">
          <div className="lp-pin">
            <h2>
              <span data-drift="-18">A clip goes in.</span>{' '}
              <span data-drift="18">A report comes out.</span>
            </h2>
          </div>
        </section>

        <Results />
        <TrainingData />
        <Models />
        <Accuracy />

        <section data-step className="lp-final" aria-labelledby="lp-final-title">
          <div data-copy className="lp-final-copy">
            <h2 id="lp-final-title">Try it on your own clip.</h2>
            <p>Upload a photo or a video and see what it finds.</p>
            <Actions signedIn={signedIn} />
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <span>AutoSmokeGuard, a university final-year project.</span>
        <a href="#main">Back to top</a>
      </footer>
    </div>
  )
}
