// How sharp the 3D scene is drawn (no DOM, no three).

const MAX_PIXELS = 5.2e6 // the whole window
const MAX_FRAME_PIXELS = 6e6 // the picture frame, which is mostly still

/**
 * Canvas pixels per CSS pixel for the whole window. Large windows get a little
 * less, so the work stays bounded, and `quality` lowers it when frames are slow.
 * A high-density screen never falls to a level that looks blurred.
 */
export function pageRatio({ dpr, width, height, small = false, quality = 1 }) {
  const full = Math.min(dpr, small ? 1.5 : 2, Math.sqrt(MAX_PIXELS / (width * height)))
  return Math.max(Math.min(full, dpr >= 1.5 ? 1.25 : 0.6), full * quality)
}

/** The same for the picture frame. It does not depend on `quality`. */
export function frameRatio({ dpr, width, height }) {
  return Math.min(dpr, 2, Math.sqrt(MAX_FRAME_PIXELS / (width * height)))
}

const LEVELS = [1, 0.83, 0.66]
const SLOW_MS = 21
const FIRST_WAIT = 4000
const LONGEST_WAIT = 64000
const SETTLED = 30000

/**
 * Picks the quality from the time between frames: `next(ms)` returns it.
 * It goes down a level when most recent frames were slow and up again after a
 * calm spell. If a higher level does not last, the next try waits twice as
 * long, so the picture never flips back and forth. `careful` starts one level
 * down, for screens where the highest one is a lot of work.
 */
export function createQuality({ careful = false } = {}) {
  let level = careful ? 1 : 0
  let slow = 0 // recent share of slow frames
  let calm = 0
  let wait = FIRST_WAIT
  let trial = Infinity // time since the last climb, until it is settled or lost
  return {
    get value() { return LEVELS[level] },
    next(ms) {
      if (!(ms > 0) || ms > 250) return LEVELS[level] // the tab was away
      slow = slow * 0.96 + (ms > SLOW_MS ? 0.04 : 0)
      calm = slow < 0.1 ? calm + ms : 0
      trial += ms
      if (level === 0 && calm > SETTLED) wait = FIRST_WAIT
      if (slow > 0.6 && level < LEVELS.length - 1) {
        level += 1
        if (trial < SETTLED) wait = Math.min(wait * 2, LONGEST_WAIT)
        trial = Infinity
        slow = 0
        calm = 0
      } else if (calm >= wait && level > 0) {
        level -= 1
        calm = 0
        trial = 0
      }
      return LEVELS[level]
    },
  }
}
