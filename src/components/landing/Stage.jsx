import { memo } from 'react'
import TruckArt from './TruckArt'

// The fixed picture behind the text: the 3D canvas, its flat stand-in and the
// marks drawn over it. Purely visual, so hidden from assistive technology; the
// page text says everything it shows. `story.js` drives it, so React must not
// render it again after the first time.
function Stage() {
  return (
    <div className="lp-stage" data-stage="loading" aria-hidden="true">
      <div className="lp-dawn" />
      <div className="lp-flat"><TruckArt id="stage" marks /></div>
      <div className="lp-mount" data-mount />
      <svg className="lp-marks">
        <path data-m="contour" className="lp-contour" />
        <path data-m="link" className="lp-link" pathLength="1" />
        <path data-m="stem" className="lp-stem" />
        <rect data-m="box" className="lp-box" rx="3" pathLength="1" />
        <rect data-m="plate" className="lp-box" rx="4" pathLength="1" />
      </svg>
      <div className="lp-tag" data-m="boxTag">Truck</div>
      <div className="lp-tag lp-tag-smoke" data-m="smokeTag">
        Smoke <b data-m="smokeText">Low</b>
      </div>
      <div className="lp-tag" data-m="plateTag">ASG 271 <span>example plate</span></div>
      <div className="lp-tag lp-tag-smoke" data-m="labelTag">Smoke</div>
      <div className="lp-shade" />
      <div className="lp-frame"><span className="lp-drawn">Illustration</span></div>
    </div>
  )
}

export default memo(Stage)
