import { test, expect } from './fixtures.js'
import process from 'node:process'

// Number-plate UI against a MOCKED API: every /api call is answered here, so no
// seeded data is needed. NOTE: the default Playwright config's globalSetup still
// logs into a real backend, so one must be running (or use a config without
// globalSetup). The spec is deterministic and exercises the
// results list, the inline correction (including a server 400), the stale-report
// banner and the History plate search / Owner column.
//
// Set PLATE_SHOTS_DIR to also save screenshots.

const API = 'http://127.0.0.1:8000'
const ID = '11111111-1111-4111-8111-111111111111'
const ME = { user_id: 1, email: 'sam@example.test', full_name: 'Sam Officer', role: 'user', created_at: '2026-01-01T00:00:00Z' }
const CORS = {
  'access-control-allow-origin': 'http://127.0.0.1:5173',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
}

const plate = (over = {}) => ({
  text: '', display: '', text_auto: '', year: null, year_auto: null, status: 'read', confidence: 0.9,
  source: 'auto', image: null, corrected_at: null, corrected_by: null, ...over,
})
const detection = (over = {}) => ({
  vehicle_id: 'd1', identified_vehicle_id: 'iv1', vehicle_type: 'truck', bounding_box: { x: 0, y: 0, w: 10, h: 10 },
  confidence: 0.9, frame_number: 12, timestamp_seconds: 1.2, crop_path: null,
  smoke: { smoke_id: 's1', mask_path: null, intensity: 0.7, severity: 'high', confidence: 0.8, area_ratio: 0.2, opacity: 0.5 },
  ...over,
})

function detail() {
  return {
    analysis_id: ID, status: 'done', progress: 100,
    media: { media_id: 'm1', filename: 'junction.mp4', media_type: 'video', url: '/media/x.mp4', width: 1280, height: 720, duration_seconds: 10 },
    created_at: '2026-01-01T00:00:00Z', start_time: '2026-01-01T00:00:00Z', end_time: new Date().toISOString(),
    duration_seconds: 12, total_vehicles: 2, total_smoke: 2, avg_confidence: 0.9, overall_severity: 'high',
    severity_counts: { low: 0, moderate: 0, high: 2 }, preview_url: null,
    report: { report_id: 'r1', generated_at: '2026-01-01T00:06:00Z' }, report_status: 'ready',
    settings_snapshot: { frame_sample_rate: 5 }, frames_processed: 10, error_message: '', annotated_frames: [],
    vehicles: [detection(), detection({ vehicle_id: 'd2', identified_vehicle_id: 'iv2', vehicle_type: 'bus', frame_number: 30 }), detection({ vehicle_id: 'd3', identified_vehicle_id: 'iv3', vehicle_type: 'car', frame_number: 44, smoke: null })],
    segmenter_mode: 'unet', device: 'cpu',
    identified_vehicles: [
      { id: 'iv1', track_index: 0, vehicle_type: 'truck', detections: 4, has_smoke: true, crop: null, plate: plate({ text: 'LEA1234', display: 'LEA-1234' }) },
      { id: 'iv2', track_index: 1, vehicle_type: 'bus', detections: 2, has_smoke: true, crop: null, plate: plate({ text: 'XYZ77', display: 'XYZ-77', status: 'uncertain', confidence: 0.4 }) },
      { id: 'iv3', track_index: 2, vehicle_type: 'car', detections: 1, has_smoke: false, crop: null, plate: plate({ status: 'skipped', source: 'auto' }) },
    ],
    plate_run: { status: 'ran', reason: '', counts: {} },
    report_stale: false,
  }
}

async function mockApi(page, { patch, historyRows, onHistory }) {
  await page.addInitScript((me) => {
    window.localStorage.setItem('asg_auth', JSON.stringify({ user: me, access: 'a', refresh: 'r' }))
  }, ME)
  const state = detail()
  await page.route(`${API}/**`, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = url.pathname
    if (path === '/api/me') return json(200, ME)
    if (path === '/api/settings') return json(200, {})
    if (path === `/api/status/${ID}`) return json(200, { job_id: ID, analysis_id: ID, status: 'done', progress: 100, stage: '', report_id: 'r1' })
    if (path === `/api/analysis/${ID}`) return json(200, state)
    if (path === `/api/analysis/${ID}/report` && req.method() === 'POST') {
      state.report_stale = false
      return json(200, { report_id: 'r2', generated_at: new Date().toISOString() })
    }
    if (path.startsWith(`/api/analysis/${ID}/identified-vehicles/`) && req.method() === 'PATCH') {
      const res = patch(req.postDataJSON(), state)
      return json(res.status, res.body)
    }
    if (path === '/api/history') { onHistory?.(url); return json(200, { count: historyRows.length, page: 1, pages: 1, page_size: 10, results: historyRows }) }
    return json(200, { count: 0, page: 1, pages: 1, page_size: 10, results: [] })
  })
}

const shot = async (page, name) => {
  if (process.env.PLATE_SHOTS_DIR) await page.screenshot({ path: `${process.env.PLATE_SHOTS_DIR}/${name}.png`, fullPage: true })
}

test.describe('Number plates (mocked API)', () => {
  test('results list, inline correction with a 400, then success and the stale banner', async ({ page }) => {
    await mockApi(page, {
      historyRows: [],
      patch: (body, state) => {
        if (!/^[A-Za-z0-9 -]{2,10}$/.test(body.plate_text)) {
          return { status: 400, body: { detail: 'Invalid', code: 'validation_error', errors: { plate_text: ['Enter 2–10 letters and digits, e.g. LEA-1234.'] } } }
        }
        const v = state.identified_vehicles[0]
        v.plate = plate({ text: body.plate_text, display: body.plate_text, source: 'officer', corrected_by: 'Sam Officer' })
        state.report_stale = true
        return { status: 200, body: v }
      },
    })
    await page.goto(`/analysis/${ID}`)

    const list = page.getByRole('list', { name: 'Identified vehicles' })
    await expect(list.getByRole('listitem')).toHaveCount(2)
    await expect(page.getByText('No plate found')).toHaveCount(0)
    // The non-smoking car was never checked: its row shows a dash, not a chip.
    const carRow = page.getByRole('row').filter({ hasText: 'Car' })
    await expect(carRow).toContainText('—')
    await expect(carRow).toContainText('Plate not checked')
    if (process.env.PLATE_SHOTS_DIR) {
      await page.locator('.card', { has: page.getByRole('heading', { name: 'Detections' }) }).first()
        .screenshot({ path: `${process.env.PLATE_SHOTS_DIR}/5-skipped-vehicle-dash.png` })
    }
    await expect(list.getByText('Read', { exact: true })).toBeVisible()
    await expect(list.getByText('Check', { exact: true })).toBeVisible()
    await shot(page, '1-results-plate-list')

    await list.getByRole('button', { name: /edit plate for truck 1/i }).click()
    const input = page.getByRole('textbox', { name: /plate for truck 1/i })
    await expect(input).toBeFocused()
    await input.fill('!!')
    await page.getByRole('button', { name: 'Save' }).click()
    const err = page.getByText('Enter 2–10 letters and digits, e.g. LEA-1234.')
    await expect(err).toBeVisible()
    await expect(input).toHaveAttribute('aria-describedby', (await err.getAttribute('id')))
    await shot(page, '2-inline-edit-400-error')

    await input.fill('LEB-9999')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(list.getByText('Corrected')).toBeVisible()
    await expect(list.getByText('LEB-9999')).toBeVisible()
    await expect(page.getByRole('button', { name: /edit plate for truck 1/i })).toBeFocused()
    const banner = page.getByRole('status', { name: /report out of date/i })
    await expect(banner).toBeVisible()
    await shot(page, '3-corrected-stale-banner')

    await banner.getByRole('button', { name: /regenerate report/i }).click()
    await expect(banner).toHaveCount(0)
  })

  test('history shows plates with status, the Owner column for other owners, and searches by plate', async ({ page }) => {
    const seen = []
    const row = (id, owner, plates) => ({
      analysis_id: id, status: 'done', progress: 100, created_at: '2026-01-01T00:00:00Z', total_vehicles: 3, total_smoke: 2,
      avg_confidence: 0.9, overall_severity: 'high', preview_url: null, report: null,
      media: { media_id: id, filename: `${id}.mp4`, media_type: 'video' }, owner, plates,
    })
    await mockApi(page, {
      patch: () => ({ status: 500, body: {} }),
      onHistory: (u) => seen.push(u.searchParams.get('plate')),
      historyRows: [
        row('own', 'Sam Officer', [{ display: 'LEA-1234', status: 'read', source: 'auto' }, { display: 'XYZ-77', status: 'uncertain', source: 'auto' }]),
        row('theirs', 'Alex Admin', [{ display: 'ABC-1', status: 'read', source: 'officer' }]),
      ],
    })
    await page.goto('/history')
    await expect(page.getByRole('columnheader', { name: 'Owner' })).toBeVisible()
    await expect(page.getByText('Alex Admin')).toBeVisible()
    await expect(page.getByText('Check', { exact: true })).toBeVisible()
    await expect(page.getByText('Corrected', { exact: true })).toBeVisible()
    await shot(page, '4-history-plates-owner')

    await page.getByLabel('Plate', { exact: true }).fill('lea')
    await expect.poll(() => seen.includes('lea')).toBe(true)
    await expect(page).toHaveURL(/plate=lea/)
  })
})
