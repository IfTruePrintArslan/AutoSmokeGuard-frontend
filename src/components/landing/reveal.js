// What the training data and the models do on scroll: the fields fill square by
// square, the line between the models draws itself, and the text comes in with
// them. No loop of its own: `story.js` calls `update` for every frame. Nothing
// is hidden in the markup or the CSS, so without these calls it is all there.
import { fieldLayout, inFlight, prefixPolygon } from './fieldMath'
import { afterTip, arrive, clamp01, groupProgress, outExpo } from './storyMath'

const RISE = 56 // how far text comes up, in pixels
const TIP = 0.72 // where on the screen the tip of the line is
const num = (n) => n.toFixed(3)

// One scattered number per square, the same every time.
const scatter = (i) => {
  const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453
  return v - Math.floor(v)
}

export function createReveals(root) {
  const texts = [...root.querySelectorAll('[data-in]')].map((el) => ({ el, y: 0, shift: 0 }))
  const builds = [...root.querySelectorAll('[data-build]')].map((el) => ({
    el,
    run: el.closest('[data-run]'),
    box: el.querySelector('[data-field]'),
    filled: el.querySelector('[data-filled]'),
    canvas: null, // made when the first square moves
    notes: [...el.querySelectorAll('[data-with], figcaption > p')].map((note) => ({ el: note, group: Number(note.dataset.with ?? 0) })),
    counts: el.querySelector('[data-field]').dataset.field.split(',').map(Number),
  }))
  const path = root.querySelector('[data-path]')
  const tip = path.querySelector('[data-tip]')
  const stops = [...path.querySelectorAll('[data-stop]')].map((el) => ({ el, y: 0 }))
  const written = new Map() // what each element was last given, to skip equal values
  let viewport = 1

  const write = (el, name, value) => {
    let known = written.get(el)
    if (!known) written.set(el, known = {})
    if (known[name] === value) return
    known[name] = value
    el.style.setProperty(name, value)
  }

  const bring = (el, p, distance = RISE) => {
    write(el, 'opacity', num(p))
    write(el, 'transform', p >= 1 ? 'none' : `translate3d(0, ${((1 - p) * distance).toFixed(1)}px, 0)`)
  }

  const measure = (scroll, height) => {
    viewport = height
    const top = (el) => el.getBoundingClientRect().top + scroll
    for (const t of texts) t.y = top(t.el) - t.shift
    for (const b of builds) {
      b.width = b.box.clientWidth
      b.total = b.counts.reduce((sum, n) => sum + n, 0)
      b.layout = fieldLayout(b.total, b.width || 1215, Number(b.box.dataset.perRow))
      const style = window.getComputedStyle(b.el)
      // The run does not move, the figure in it may be held still.
      const y = top(b.run)
      const field = y + (parseFloat(style.paddingTop) || 0)
      if (style.position === 'sticky') {
        // Held in the middle of the space below the header.
        const hold = Math.max(76, Math.round((viewport + 40 - b.el.offsetHeight) / 2))
        write(b.el, '--hold', `${hold}px`)
        const held = y + b.run.offsetHeight - b.el.offsetHeight - hold
        b.from = y - viewport * 0.72
        b.to = held - viewport * 0.14
      } else {
        b.from = field - viewport * 0.86
        b.to = Math.max(field + b.layout.height - viewport * 0.72, b.from + viewport * 0.4)
      }
      b.colors ??= [...b.filled.children].map((g) => window.getComputedStyle(b.box.querySelector(`pattern .is-${g.dataset.group}`)).fill)
      b.drawn = null
    }
    for (const s of stops) {
      const title = s.el.querySelector('h3') ?? s.el
      const style = window.getComputedStyle(title)
      s.y = top(title) + (parseFloat(style.paddingTop) || 0) + (parseFloat(style.lineHeight) || 0) / 2
    }
  }

  // The squares that have set off but are not in place yet.
  const drawFlight = (b, groups) => {
    const { layout } = b
    const { cell, upright, perLine, width, height } = layout
    const flights = b.counts.map((n, i) => inFlight(n, groups[i], width < 600 ? 0.14 : 0.3))
    const active = flights.some((f) => f.started > f.settled)
    if (!active) {
      if (b.canvas) write(b.canvas, 'display', 'none')
      return
    }
    if (!b.canvas) {
      b.canvas = document.createElement('canvas')
      b.canvas.setAttribute('aria-hidden', 'true')
      b.box.append(b.canvas)
    }
    const { canvas } = b
    write(canvas, 'display', 'block')
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    if (canvas.width !== Math.round(b.width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(b.width * ratio)
      canvas.height = Math.round(height * ratio)
      write(canvas, 'width', `${b.width}px`)
      write(canvas, 'height', `${height}px`)
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, b.width, height)
    const size = cell - (cell > 8 ? 2 : 1)
    const far = upright ? Math.min(620, width * 0.5) : 220
    const wide = upright ? height * 0.55 : width * 0.3
    let first = 0
    flights.forEach((f, k) => {
      ctx.fillStyle = b.colors[k]
      for (let i = f.settled; i < f.started; i += 1) {
        const n = first + i
        const u = f.at(i)
        const left = 1 - outExpo(u, 7)
        const ahead = left * far * (0.35 + 0.65 * scatter(n))
        const aside = left * wide * (scatter(n + 0.5) - 0.5)
        const line = Math.floor(n / perLine) * cell
        const spot = (n % perLine) * cell
        ctx.globalAlpha = Math.min(1, u * 4)
        ctx.fillRect(upright ? line + ahead : spot + aside, upright ? spot + aside : line + ahead, size, size)
      }
      first += b.counts[k]
    })
    ctx.globalAlpha = 1
  }

  const fill = (b, scroll) => {
    const t = clamp01((scroll - b.from) / (b.to - b.from))
    if (!Number.isFinite(t) || t === b.drawn) return
    b.drawn = t
    const groups = groupProgress(t, b.counts)
    const settled = groups.reduce((sum, g, i) => sum + inFlight(b.counts[i], g, b.layout.width < 600 ? 0.14 : 0.3).settled, 0)
    write(b.filled, 'clip-path', settled === b.total
      ? 'none'
      : `polygon(${prefixPolygon(settled, b.layout).map(([x, y]) => `${x}px ${y}px`).join(',')})`)
    drawFlight(b, groups)
    for (const note of b.notes) bring(note.el, outExpo(groups[note.group] * 2.2, 5), 22)
  }

  const drawPath = (scroll) => {
    const start = stops[0].y
    const length = stops[stops.length - 1].y - start
    const at = scroll + viewport * TIP
    const drawn = length > 0 ? clamp01((at - start) / length) : 1
    write(path, '--drawn', num(drawn))
    write(tip, 'transform', `translateY(${(drawn * length).toFixed(1)}px)`)
    // The light goes out as the last stop takes over.
    write(tip, 'opacity', num(clamp01((at - start) / 60) * clamp01((start + length - at) / 60 + 1)))
    const reach = viewport * 0.24
    for (const { el, y } of stops) {
      const lit = afterTip(at, y, reach)
      write(el, '--lit', num(lit))
      write(el, '--told', num(afterTip(at, y, reach, 0.14)))
      if (el.classList.contains('is-ours')) {
        const near = clamp01((at - y) / (reach * 2.2))
        write(el, '--glow', num(Math.sin(Math.PI * Math.sqrt(near))))
      }
    }
  }

  return {
    measure,
    update(scroll) {
      for (const t of texts) {
        const p = arrive(t.y, scroll, viewport)
        t.shift = (1 - p) * RISE
        bring(t.el, p)
      }
      for (const b of builds) fill(b, scroll)
      drawPath(scroll)
    },
    /** Everything in place, as the page is without any motion. */
    complete() {
      if (!written.size) return
      written.forEach((known, el) => Object.keys(known).forEach((name) => el.style.removeProperty(name)))
      written.clear()
      for (const t of texts) t.shift = 0
      for (const b of builds) {
        b.drawn = null
        b.canvas?.remove()
        b.canvas = null
      }
    },
  }
}
