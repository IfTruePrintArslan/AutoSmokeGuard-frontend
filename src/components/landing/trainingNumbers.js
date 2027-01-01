// What the smoke model was trained on. Every number the landing page shows
// about the training data is here or is worked out from here.
// Source: training-data/README.txt, 1 January 2027. Update both together.
export const PICTURES = {
  made: 591, // computer-made smoke on a real photo
  realPhotos: 1208, // real exhaust smoke
  realStills: 1517, // real exhaust smoke, stills taken from videos
  clean: 16367, // no smoke
}

// All real. The made smoke was only ever put on pictures.
export const VIDEOS = { smoky: 307, clean: 516 }

// The final test clips, kept apart from the training data.
export const TEST_CLIPS = { smoky: 113, clean: 294 }

const percent = (part, whole) => Math.round((part / whole) * 100)

// The smoke map's final photo test: smoky photos it found the smoke in.
// Source: final photo test, the results table in the backend README.
const photoTest = { found: 338, smoky: 359 }
export const PHOTO_TEST = { ...photoTest, foundShare: percent(photoTest.found, photoTest.smoky) }

const realSmoke = PICTURES.realPhotos + PICTURES.realStills
const smoky = realSmoke + PICTURES.made
const pictures = smoky + PICTURES.clean
const real = pictures - PICTURES.made

export const TOTALS = {
  pictures,
  real,
  realSmoke,
  smoky,
  videos: VIDEOS.smoky + VIDEOS.clean,
  testClips: TEST_CLIPS.smoky + TEST_CLIPS.clean,
  realShare: percent(real, pictures),
  madeShare: percent(PICTURES.made, pictures),
  smokyRealShare: percent(realSmoke, smoky),
  smokyMadeShare: percent(PICTURES.made, smoky),
}

export const count = (n) => n.toLocaleString('en-GB')
