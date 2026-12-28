import { request } from '@playwright/test'
import {
  test,
  expect,
  API_BASE,
  DEMO_AUTH,
  readAccessToken,
  seedAnalysisWithSettings,
  seedSlowVideoAnalysis,
} from './fixtures.js'

test.use({ storageState: DEMO_AUTH })

// The dashboard's KPI cards use the page's default window (see
// DashboardPage.jsx `fetchStats(30)`), so the ground truth is the API's
// `totals.analyses` for the same `days=30` window.
const DASHBOARD_DAYS = 30

// The old static mockup hardcoded these three KPI numbers — asserting the
// live values differ from them is a cheap, concrete way to prove the
// dashboard is reading real data and not a leftover fixture.
const MOCKUP_TOTAL_ANALYSES = '248'
const MOCKUP_HIGH_SEVERITY = '32'
const MOCKUP_REPORTS_ISSUED = '196'

// Reads the demo user's "Total analyses" straight from the API. The shared
// dev DB accumulates rows from other testers and earlier runs, so the
// assertion compares the UI to this live value rather than a fixed count.
async function fetchApiTotalAnalyses(token) {
  const ctx = await request.newContext({
    baseURL: API_BASE,
    extraHTTPHeaders: { Authorization: `Bearer ${token}` },
  })
  try {
    const res = await ctx.get(`/api/dashboard/stats?days=${DASHBOARD_DAYS}`)
    if (!res.ok()) throw new Error(`dashboard stats failed: ${res.status()} ${await res.text()}`)
    return (await res.json()).totals.analyses
  } finally {
    await ctx.dispose()
  }
}

test.describe('Dashboard', () => {
  test('KPI values are real, charts render, and the processing queue reflects an in-flight job', async ({ page }) => {
    const token = readAccessToken(DEMO_AUTH)

    // Make the demo user's window non-empty so the "real, positive number"
    // check below is meaningful on a fresh DB (no seeded analyses).
    if ((await fetchApiTotalAnalyses(token)) === 0) {
      await seedAnalysisWithSettings({}, { accessToken: token })
      await expect
        .poll(() => fetchApiTotalAnalyses(token), { timeout: 15_000 })
        .toBeGreaterThan(0)
    }

    await page.goto('/dashboard')

    const kpiValue = (label) => page.locator('.card', { hasText: label }).locator('.mono').first()

    // Wait for the KPI to render before reading it (not a skeleton/blank).
    await expect(kpiValue('Total analyses')).toHaveText(/^\d+$/)

    // The UI and the API are read at slightly different moments and other
    // testers may be writing rows, so poll until the KPI matches the API's
    // current truth.
    let apiTotal
    await expect
      .poll(
        async () => {
          apiTotal = await fetchApiTotalAnalyses(token)
          const ui = Number((await kpiValue('Total analyses').textContent())?.trim())
          return ui === apiTotal ? 'match' : `ui=${ui} api=${apiTotal}`
        },
        { message: 'Total analyses KPI should equal the API total for the same window', timeout: 15_000 }
      )
      .toBe('match')

    const totalAnalyses = (await kpiValue('Total analyses').textContent())?.trim()
    const highSeverity = (await kpiValue('High severity').textContent())?.trim()
    const reportsIssued = (await kpiValue('Reports issued').textContent())?.trim()

    expect(Number(totalAnalyses), 'total analyses should be a real, positive number').toBeGreaterThan(0)
    expect(totalAnalyses).not.toBe(MOCKUP_TOTAL_ANALYSES)
    expect(highSeverity).not.toBe(MOCKUP_HIGH_SEVERITY)
    expect(reportsIssued).not.toBe(MOCKUP_REPORTS_ISSUED)

    // --- Charts actually render data, not an empty <svg> --------------------
    const lineChartCard = page.locator('.card', { hasText: 'Detections over time' })
    await expect(lineChartCard.locator('svg path')).not.toHaveCount(0)

    const donutCard = page.locator('.card', { hasText: 'Severity distribution' }).first()
    if (await donutCard.getByText('No detections yet.').isVisible().catch(() => false)) {
      throw new Error('Severity distribution donut reports "No detections yet." despite analyses having run')
    }
    await expect(donutCard.locator('svg path')).not.toHaveCount(0)

    // Recharts animates the donut in on mount (~a few hundred ms) — give it
    // a moment to settle before the deliverable screenshot, otherwise it
    // captures a mid-animation sliver instead of the finished ring.
    await page.waitForTimeout(1000)
    await page.screenshot({ path: 'e2e/__screenshots__/dashboard.png', fullPage: true })

    // --- Processing queue reflects a real in-flight job ----------------------
    // A still image finishes in well under 100ms here (measured directly
    // against the API) — too fast for any browser round trip to observe —
    // so this uses a video with frame_sample_rate=1, which empirically
    // takes a couple of real seconds, to give the dashboard a fair chance
    // to actually show it mid-flight.
    await seedSlowVideoAnalysis()

    const dashboardLink = page.getByRole('link', { name: 'Dashboard' })
    const uploadLink = page.getByRole('link', { name: 'Upload', exact: true })

    await expect
      .poll(
        async () => {
          // Client-side route bounce (not page.reload()) — much cheaper
          // than a full reload, so more polls fit inside the job's window.
          await uploadLink.click()
          await dashboardLink.click()
          const queueCard = page.locator('.card', { hasText: 'Processing queue' })
          return (await queueCard.textContent()) || ''
        },
        { timeout: 20_000, intervals: [50, 100, 150, 250, 400] }
      )
      .toContain('sample_stack_smoking_real.mp4')
  })
})
