// The landing page's single animation loop: smooth scrolling, the story
// position, the text, the marks over the picture and the 3D scene all move
// from here. React only renders the markup; nothing in this file sets state.
import Lenis from 'lenis'
import { closedPath, topAt } from './scene/outline'
import { createReveals } from './reveal'
import { createQuality } from './sharpness'
import { clamp01, copyOpacity, isMeasured, journeyLook, MADE, ramp, severityAt, severityColorAt, storyPosition } from './storyMath'

const STILL_TIME = 14
const px = (n) => n.toFixed(1)

function canUseWebGL() {
  if (typeof window.WebGL2RenderingContext === 'undefined') return false
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

export function startStory(root, { reduced }) {
  const stage = root.querySelector('[data-stage]')
  const mount = stage.querySelector('[data-mount]')
  const frameBox = stage.querySelector('.lp-frame')
  const marks = Object.fromEntries([...stage.querySelectorAll('[data-m]')].map((el) => [el.dataset.m, el]))
  const sections = [...root.querySelectorAll('[data-step]')]
  const copies = sections.map((el) => el.querySelector('[data-copy]'))
  const rises = [...root.querySelectorAll('[data-rise]')]
  const drifts = [...root.querySelectorAll('[data-drift]')]
  const reveals = reduced ? null : createReveals(root)
  const makingSteps = [...root.querySelectorAll('[data-journey-step]')]
  const makingCopies = makingSteps.map((el) => el.querySelector('[data-copy]'))
  const progress = root.querySelector('[data-progress]')
  const ladder = root.querySelector('[data-ladder]')

  let destroyed = false
  let scene = null
  let lenis = null
  let frame = 0
  let steps = []
  let riseBoxes = []
  let making = { steps: [], top: 0, bottom: 0, measured: false }
  let easedMaking = null
  let framed = false // the scene knows the frame's box
  let makingTime = 6
  let viewport = window.innerHeight
  let maxScroll = 1
  let measured = false
  let eased = null
  let light = 0
  let clock = reduced ? STILL_TIME : 4
  let last = 0
  let severity = ''
  let step = -1
  const quality = createQuality({ careful: window.devicePixelRatio >= 1.5 && window.innerWidth >= 900 })
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 }
  const color = {}
  const vehicle = { x: 0, y: 0 }
  let smokeTagWidth = 100
  let tagX = 0
  let tagTop = 0
  let smokeSeen = false

  const measure = () => {
    const y = window.scrollY
    viewport = window.innerHeight
    const box = (el) => {
      const r = el.getBoundingClientRect()
      return { top: r.top + y, height: r.height }
    }
    steps = sections.map(box)
    reveals?.measure(y, viewport)
    riseBoxes = rises.map(box)
    const parts = makingSteps.map(box)
    const end = parts[parts.length - 1]
    making = { steps: parts, top: parts[0].top, bottom: end.top + end.height, measured: isMeasured(parts, viewport) }
    smokeTagWidth = marks.smokeTag.offsetWidth || smokeTagWidth
    measured = isMeasured(steps, viewport)
    maxScroll = Math.max(1, document.documentElement.scrollHeight - viewport)
  }

  const show = (el, value) => {
    el.style.opacity = value.toFixed(3)
    el.style.visibility = value < 0.004 ? 'hidden' : 'visible'
  }

  const place = (el, x, y) => { el.style.transform = `translate3d(${px(x)}px, ${px(y)}px, 0)` }

  const drawMarks = (q, m) => {
    const leave = 1 - ramp(q, 3.55, 3.8)
    const box = ramp(q, 0.84, 1.3)
    const smoke = ramp(q, 1.88, 2.3)
    const link = ramp(q, 2.16, 2.42)
    const plate = ramp(q, 3.9, 4.2) * (1 - ramp(q, 4.5, 4.68))
    const width = stage.clientWidth

    severityColorAt(q, color)
    stage.style.setProperty('--sev', `rgb(${Math.round(color.x * 255)} ${Math.round(color.y * 255)} ${Math.round(color.z * 255)})`)

    show(marks.box, box > 0 ? leave : 0)
    show(marks.boxTag, ramp(q, 1.08, 1.26) * leave)
    if (box > 0 && leave > 0) {
      const { x, y, w, h } = m.box
      for (const [k, v] of Object.entries({ x, y, width: w, height: h })) marks.box.setAttribute(k, px(v))
      marks.box.style.strokeDashoffset = 1 - box
      vehicle.x = Math.min(Math.max(x - 1, 12), width - 90)
      vehicle.y = Math.max(y - 32, 64)
      place(marks.boxTag, vehicle.x, vehicle.y)
    }

    show(marks.contour, smoke > 0 ? smoke * leave : 0)
    show(marks.link, link > 0 ? leave : 0)
    show(marks.stem, ramp(q, 2.2, 2.4) * leave)
    show(marks.smokeTag, ramp(q, 2.2, 2.4) * leave)
    if (smoke > 0 && leave > 0 && m.outline) {
      marks.contour.setAttribute('d', closedPath(m.outline))
      // The smoke's tag sits above the outline, always clear of the
      // vehicle's tag, and the link joins the two.
      const peak = m.outline.reduce((best, p) => (p[1] < best[1] ? p : best))
      // The highest point can hop between two lobes; the tag follows it calmly.
      const calm = smokeSeen && !reduced ? 0.06 : 1
      tagX += (peak[0] - tagX) * calm
      tagTop += (peak[1] - tagTop) * Math.max(calm, 0.12)
      smokeSeen = true
      const tag = {
        x: Math.max(12, Math.min(tagX - 52, vehicle.x - smokeTagWidth - 44)),
        y: Math.max(tagTop - 46, 64),
      }
      // On a phone there is no room beside the vehicle's tag: sit below it.
      const narrow = vehicle.x - tag.x - smokeTagWidth < 30
      if (narrow) tag.y = Math.max(tag.y, vehicle.y + 46)
      const foot = topAt(m.outline, tag.x + 14)
      place(marks.smokeTag, tag.x, tag.y)
      const from = { x: tag.x + smokeTagWidth, y: tag.y + 13 }
      const to = { x: vehicle.x, y: vehicle.y + 13 }
      const reach = Math.max(24, Math.abs(to.x - from.x) * 0.45)
      const up = Math.min(tag.x + smokeTagWidth / 2, vehicle.x - 18)
      marks.link.setAttribute('d', narrow
        ? `M${px(up)} ${px(tag.y)}C${px(up)} ${px(to.y)} ${px(up)} ${px(to.y)} ${px(to.x)} ${px(to.y)}`
        : `M${px(from.x)} ${px(from.y)}C${px(from.x + reach)} ${px(from.y)} ${px(to.x - reach)} ${px(to.y)} ${px(to.x)} ${px(to.y)}`)
      marks.link.style.strokeDashoffset = 1 - link
      const stem = Math.min(Math.max(foot[0], tag.x + 14), tag.x + smokeTagWidth - 14)
      marks.stem.setAttribute('d', `M${px(stem)} ${px(tag.y + 26)}L${px(foot[0])} ${px(foot[1])}`)
    }

    if (smoke === 0) smokeSeen = false

    show(marks.plate, plate)
    show(marks.plateTag, ramp(q, 4.1, 4.3) * (1 - ramp(q, 4.5, 4.66)))
    if (plate > 0) {
      const pad = Math.max(6, m.plate.w * 0.05)
      const r = { x: m.plate.x - pad, y: m.plate.y - pad, width: m.plate.w + pad * 2, height: m.plate.h + pad * 2 }
      for (const [k, v] of Object.entries(r)) marks.plate.setAttribute(k, px(v))
      marks.plate.style.strokeDashoffset = 1 - plate
      place(marks.plateTag, r.x, r.y + r.height + 12)
    }
  }

  const moveCopy = (el, i, q) => {
    const o = copyOpacity(i, q)
    show(el, o)
    // Leaving text drifts up at a quarter of the scroll speed, so it has
    // faded out before it could slide under the header.
    const y = q < i ? (1 - o) * 46 : Math.max(0, Math.min(q, i + 0.64) - i - 0.5) * 2 * viewport * 0.75
    el.style.transform = `translate3d(0, ${px(y)}px, 0)`
  }

  // The steps that make a synthetic picture borrow the 3D scene: the stage is
  // cut to a frame that scrolls in with them, holds still and scrolls away.
  // True while that frame is on screen. The plain version of these steps
  // (phone, reduced motion, no WebGL) has its own drawings and needs none of it.
  const updateMaking = (scroll, dt) => {
    const held = !reduced && making.measured && window.innerWidth >= 900 && stage.dataset.stage !== 'static'
    const on = held && scroll + viewport > making.top && scroll < making.bottom
    if (stage.dataset.frame !== String(on)) {
      stage.dataset.frame = String(on)
      for (const key of ['box', 'boxTag', 'contour', 'link', 'stem', 'smokeTag', 'plate', 'plateTag', 'labelTag']) show(marks[key], 0)
      if (!on) {
        stage.style.transform = ''
        easedMaking = null
        scene?.setFrame(null)
      }
      framed = false
    }
    if (!held) {
      makingCopies.forEach((el) => el.removeAttribute('style'))
      return false
    }
    const j = scroll < making.top ? 0 : storyPosition(making.steps, Math.max(scroll, 1), viewport)
    makingCopies.forEach((el, i) => moveCopy(el, i, j))
    if (!on) return false

    const away = Math.max(0, making.top - scroll) + Math.min(0, making.bottom - viewport - scroll)
    const dpr = window.devicePixelRatio || 1
    const offset = Math.round(away * dpr) / dpr // between two pixels it would blur
    stage.style.transform = `translate3d(0, ${offset}px, 0)`
    show(stage, 1)
    if (!scene) return true
    if (!framed) {
      // Whole pixels around the frame, so the canvas lines up with the screen.
      const x = Math.floor(frameBox.offsetLeft)
      const y = Math.floor(frameBox.offsetTop)
      scene.setFrame({ x, y, width: frameBox.offsetWidth + 2, height: frameBox.offsetHeight + 2 })
      framed = true
    }
    if (easedMaking === null) easedMaking = j
    easedMaking += (j - easedMaking) * (1 - Math.exp(-dt * 7.5))
    if (Math.abs(j - easedMaking) < 0.0002) easedMaking = j
    const look = journeyLook(easedMaking)
    makingTime += dt * look.flow
    light = Math.min(1, light + dt / 1.5)
    const { outline } = scene.renderMaking({ j: easedMaking, time: makingTime, light: 1 - (1 - light) ** 3 })
    show(marks.contour, outline ? look.label : 0)
    show(marks.labelTag, outline ? ramp(easedMaking, 2.9, 3.08) : 0)
    if (outline) {
      stage.style.setProperty('--sev', `rgb(${MADE.map((c) => Math.round(c * 255)).join(' ')})`)
      marks.contour.setAttribute('d', closedPath(outline))
      const peak = outline.reduce((best, p) => (p[1] < best[1] ? p : best))
      place(marks.labelTag, peak[0] - 34, peak[1] - 36)
    }
    return true
  }

  const update = (now) => {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
    last = now
    const scroll = window.scrollY
    const q = storyPosition(steps, scroll, viewport)
    if (eased === null) eased = q
    eased += (q - eased) * (reduced ? 1 : 1 - Math.exp(-dt * 7.5))
    if (Math.abs(q - eased) < 0.0002) eased = q

    progress.style.transform = `scaleY(${clamp01(scroll / maxScroll).toFixed(4)})`

    const current = Math.round(Math.min(sections.length - 1, Math.max(0, q - 0.25)))
    if (current !== step) {
      step = current
      stage.dataset.at = String(step)
    }
    const at = reduced ? step + 0.49 : eased
    const level = severityAt(at)
    if (level !== severity) {
      severity = level
      ladder.dataset.level = level
      marks.smokeText.textContent = { low: 'Low', moderate: 'Moderate', high: 'High' }[level]
      smokeTagWidth = marks.smokeTag.offsetWidth || smokeTagWidth
    }

    if (!measured) {
      // Without real positions nothing may be hidden or moved.
      copies.forEach((el) => el?.removeAttribute('style'))
      rises.forEach((el) => el.style.removeProperty('--p'))
      reveals?.complete()
    } else if (!reduced) {
      copies.forEach((el, i) => {
        if (el) moveCopy(el, i, q)
      })
      rises.forEach((el, i) => {
        const { top, height } = riseBoxes[i]
        const p = clamp01((scroll + viewport - top) / (viewport * 0.72 + Math.min(height, viewport) * 0.25))
        el.style.setProperty('--p', (1 - (1 - p) ** 3).toFixed(4))
      })
      reveals.update(scroll)
      const inter = steps[5]
      if (inter && scroll > inter.top - viewport && scroll < inter.top + inter.height) {
        const p = (scroll - inter.top + viewport) / (inter.height + viewport)
        drifts.forEach((el) => {
          el.style.transform = `translate3d(${((p - 0.5) * Number(el.dataset.drift) * (window.innerWidth < 900 ? 0.35 : 1)).toFixed(3)}vw, 0, 0)`
        })
      }
    }

    if (updateMaking(scroll, dt)) {
      stage.dataset.open = 'false'
      return false // mostly still, and always drawn sharp
    }

    const fifth = measured && steps[5]
    const final = measured && steps[6]
    const out = fifth ? ramp(scroll, fifth.top + fifth.height - viewport * 0.95, fifth.top + fifth.height - viewport * 0.35) : 0
    const back = final ? ramp(scroll, final.top - viewport * 0.8, final.top - viewport * 0.15) : 0
    const visible = Math.max((1 - out) * (1 - 0.3 * ramp(q, 4.7, 5)), back)
    show(stage, visible)
    const open = String(visible > 0.5)
    if (stage.dataset.open !== open) stage.dataset.open = open

    if (!scene || visible < 0.004) return false
    if (reduced) light = 1
    else {
      clock += dt
      light = Math.min(1, light + dt / 1.5)
      pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-dt * 3.5))
      pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-dt * 3.5))
    }
    const lit = 1 - (1 - light) ** 3
    drawMarks(at, scene.render({ q: at, view: reduced ? 0.5 : at, time: clock, light: lit, pointer }))
    return true
  }

  const loop = (now) => {
    frame = requestAnimationFrame(loop)
    lenis?.raf(now)
    const ms = now - last
    // Lower the resolution, never the motion, while the machine cannot keep up.
    if (update(now) && light === 1) scene.setQuality(quality.next(ms))
  }

  const once = () => {
    if (!reduced || frame) return
    frame = requestAnimationFrame((now) => {
      frame = 0
      update(now)
    })
  }

  const onResize = () => {
    measure()
    framed = false
    scene?.resize()
    once()
  }
  const onPointer = (e) => {
    if (e.pointerType === 'touch') return
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1
    pointer.ty = (e.clientY / window.innerHeight) * 2 - 1
  }
  const onVisible = () => {
    cancelAnimationFrame(frame)
    frame = 0
    last = 0
    if (document.hidden) return
    measure() // a window that was hidden while loading had no size
    if (reduced) once()
    else frame = requestAnimationFrame(loop)
  }

  const goTo = (target, immediate = false) => {
    if (lenis) lenis.scrollTo(target, { immediate, duration: 1.5, easing: (t) => 1 - (1 - t) ** 4 })
    else target.scrollIntoView()
  }
  // In-page links glide through lenis, and still move focus and the address.
  const onClick = (e) => {
    const link = e.target.closest?.('a[href^="#"]')
    if (!link || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const target = document.getElementById(link.getAttribute('href').slice(1))
    if (!target) return
    e.preventDefault()
    window.history.replaceState(window.history.state, '', link.getAttribute('href'))
    target.focus({ preventScroll: true })
    goTo(target)
  }

  // Keys scroll natively. End a glide that is still running, or it would undo
  // what the key just did.
  const onKey = (e) => {
    if (lenis?.isScrolling === 'smooth' && /^(Home|End|Page|Arrow| $)/.test(e.key)) lenis.scrollTo(window.scrollY, { immediate: true, force: true })
  }

  const toStatic = () => {
    stage.dataset.stage = 'static'
    scene?.dispose()
    scene = null
  }

  const load = async () => {
    if (!canUseWebGL()) return toStatic()
    try {
      const { createScene } = await import('./scene/createScene')
      if (destroyed) return undefined
      const made = await createScene(mount, { onLost: toStatic })
      if (destroyed) return made.dispose()
      scene = made
      scene.setQuality(quality.value)
      stage.dataset.stage = 'live'
      onResize()
    } catch {
      if (!destroyed) toStatic()
    }
    return undefined
  }

  measure()
  if (!reduced) {
    try {
      lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 1, autoRaf: false })
    } catch {
      lenis = null // the browser's own scrolling does the job
    }
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('keydown', onKey, { capture: true })
  }
  window.addEventListener('resize', onResize)
  window.addEventListener('scroll', once, { passive: true })
  document.addEventListener('visibilitychange', onVisible)
  root.addEventListener('click', onClick)
  const observer = new ResizeObserver(onResize)
  observer.observe(root)
  const hash = window.location.hash.slice(1)
  document.fonts?.ready?.then(() => { if (!destroyed) onResize() })
  const initial = hash && document.getElementById(hash)
  if (initial && root.contains(initial)) goTo(initial, true)
  onVisible()
  // Let the headline and the buttons paint before the 3D code is fetched.
  const timer = setTimeout(load, 60)

  return () => {
    destroyed = true
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    observer.disconnect()
    window.removeEventListener('resize', onResize)
    window.removeEventListener('scroll', once)
    window.removeEventListener('pointermove', onPointer)
    window.removeEventListener('keydown', onKey, { capture: true })
    document.removeEventListener('visibilitychange', onVisible)
    root.removeEventListener('click', onClick)
    lenis?.destroy()
    scene?.dispose()
    scene = null
    reveals?.complete()
    for (const el of [...copies, ...makingCopies, ...drifts, stage]) el?.removeAttribute('style')
    stage.dataset.stage = 'loading'
    delete stage.dataset.frame
  }
}
