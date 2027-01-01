import { SEVERITY_COLORS } from '../../lib/severity'
import SeverityBadge from '../ui/SeverityBadge'
import TruckArt from './TruckArt'

// Sample data only, and labelled as such next to every panel.
const ROWS = [
  { file: 'ring-road-evening.mp4', vehicle: 'Truck', plate: 'ASG 271', severity: 'high' },
  { file: 'junction-north.mp4', vehicle: 'Bus', plate: 'Not read', severity: 'moderate' },
  { file: 'school-gate.jpg', vehicle: 'Car', plate: 'ASG 604', severity: 'low' },
  { file: 'flyover-rain.mp4', vehicle: 'Car', plate: 'Not read', severity: 'none' },
  { file: 'market-street.mp4', vehicle: 'Motorcycle', plate: 'Not read', severity: 'low' },
]
const SPLIT = [
  { key: 'low', label: 'Low', share: 50 },
  { key: 'moderate', label: 'Moderate', share: 30 },
  { key: 'high', label: 'High', share: 20 },
]
const LINE = 'M0 92C22 88 34 70 56 72S92 96 116 84 152 40 178 46 214 74 238 62 276 22 304 30 340 50 360 38'

function Bar() {
  return (
    <div className="lp-bar">
      {SPLIT.map((s) => <i key={s.key} style={{ flexGrow: s.share, background: SEVERITY_COLORS[s.key] }} />)}
    </div>
  )
}

function Example({ children }) {
  return <figcaption className="lp-example">{children}</figcaption>
}

export default function Results() {
  return (
    <section id="result" tabIndex={-1} className="lp-results" aria-label="What you get back">
      <div className="lp-result lp-result-report">
        <figure data-rise className="lp-rise lp-rise-report">
          <div className="lp-panel lp-paper" aria-hidden="true">
            <div className="lp-paper-head">
              <div>
                <small>AutoSmokeGuard</small>
                <strong>Smoke Analysis Report</strong>
                <span>Example report</span>
              </div>
              <em>High</em>
            </div>
            <div className="lp-paper-frame"><TruckArt id="report" marks /></div>
            <dl>
              <div><dt>Source file</dt><dd>ring-road-evening.mp4</dd></div>
              <div><dt>Media type</dt><dd>Video</dd></div>
              <div><dt>Vehicle</dt><dd>Truck</dd></div>
              <div><dt>Number plate</dt><dd>ASG 271</dd></div>
            </dl>
            <b>Severity distribution</b>
            <Bar />
            <p>Automatically generated. Supporting evidence for a person to judge.</p>
          </div>
          <Example>Example report with sample data</Example>
        </figure>
        <div className="lp-result-text">
          <h2>A report you can hand over.</h2>
          <p>
            Download the result as a PDF: the marked picture, the severity, the details of the file and
            the plate if it could be read.
          </p>
        </div>
      </div>

      <div className="lp-result lp-result-history">
        <div className="lp-result-text">
          <h2>Nothing you checked gets lost.</h2>
          <p>Every analysis stays in your history. Filter it by severity, vehicle type, date or number plate.</p>
        </div>
        <figure data-rise className="lp-rise lp-rise-history">
          <div className="lp-panel lp-screen" aria-hidden="true">
            <div className="lp-screen-head">History</div>
            <div className="lp-rows">
              {ROWS.map((r) => (
                <div key={r.file} className="lp-row">
                  <span>{r.file}</span>
                  <span>{r.vehicle}</span>
                  <span>{r.plate}</span>
                  <SeverityBadge severity={r.severity} />
                </div>
              ))}
            </div>
          </div>
          <Example>Example history with sample data</Example>
        </figure>
      </div>

      <div className="lp-result lp-result-dash">
        <figure data-rise className="lp-rise lp-rise-dash">
          <div className="lp-panel lp-screen" aria-hidden="true">
            <div className="lp-screen-head">Detections over time</div>
            <svg viewBox="0 0 360 120" className="lp-chart" preserveAspectRatio="none">
              <path d="M0 30H360M0 62H360M0 94H360" stroke="#232323" vectorEffect="non-scaling-stroke" />
              <path d={`${LINE}V120H0Z`} fill="rgba(255,255,255,.05)" />
              <path d={LINE} fill="none" stroke="#ededed" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="lp-screen-foot">
              <span>Severity</span>
              <Bar />
              <ul>
                {SPLIT.map((s) => <li key={s.key}><i style={{ background: SEVERITY_COLORS[s.key] }} />{s.label}</li>)}
              </ul>
            </div>
          </div>
          <Example>Example dashboard with sample data</Example>
        </figure>
        <div className="lp-result-text">
          <h2>Step back and see the pattern.</h2>
          <p>The dashboard adds your analyses up over time and shows how severity is spread.</p>
        </div>
      </div>
    </section>
  )
}
