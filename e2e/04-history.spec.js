import { test, expect, registerTestUser, loginAs, seedQueuedAnalyses, seedAnalysisWithSettings, SAMPLE } from './fixtures.js'

// This suite asserts *exact* row counts, filtered-set sizes, and page
// boundaries — none of which the shared demo account can guarantee. Every
// other spec file (and every repeated run of this one) keeps adding its own
// analyses to that account, which is exactly what made this suite order-
// dependent before (see defect D30: a previous run failed purely because
// unrelated "moderate" rows had accumulated in the shared history). A
// brand-new, uniquely-tagged user per run gives this suite a history table
// only it has ever written to.
test.describe('History', () => {
  let auth

  test.beforeAll(async () => {
    auth = await registerTestUser('history')
    // 12 freshly queued rows guarantees > 10 (the default page size) so
    // pagination has something real to page through, and guarantees rows
    // with no severity yet (freshly queued), which the severity-filter
    // assertion below relies on to prove the row set actually narrows.
    await seedQueuedAnalyses(12, { accessToken: auth.access, tag: 'history-pagination' })
    // A uniquely-named row this run owns outright, for the filename-search
    // assertion — not a row incidentally left behind by an unrelated spec.
    await seedAnalysisWithSettings(
      {},
      {
        accessToken: auth.access,
        mediaPath: SAMPLE.carSmoking,
        filename: 'sample_coldstart_smoking_real.jpg',
        tag: 'history-search',
      }
    )
  })

  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth)
  })

  test('shows rows for analyses already run, and filters/searches/paginates', async ({ page }) => {
    const unfilteredResponse = page.waitForResponse(
      (res) => res.url().includes('/api/history') && !res.url().includes('severity=') && res.ok()
    )
    await page.goto('/history')
    const unfilteredTotal = (await (await unfilteredResponse).json()).count

    const dataRows = () => page.locator('table tbody tr:has(td)')
    await expect(dataRows().first()).toBeVisible()

    const totalBefore = await dataRows().count()
    expect(totalBefore, 'expected rows for the analyses this run seeded').toBeGreaterThan(0)
    await page.screenshot({ path: 'e2e/__screenshots__/history.png', fullPage: true })

    // --- Filter by severity: URL updates and the row set narrows ---------
    const filteredResponse = page.waitForResponse(
      (res) => res.url().includes('/api/history') && res.url().includes('severity=moderate') && res.ok()
    )
    await page.locator('[aria-label="Filter by severity"]').click()
    await page.getByRole('option', { name: 'Moderate' }).click()

    await expect(page).toHaveURL(/severity=moderate/)
    // The request carried the filter, and the server's answer is narrower
    // than the unfiltered set and contains only moderate rows.
    const filtered = await (await filteredResponse).json()
    expect(filtered.count, 'filtering by a concrete severity should narrow the result set').toBeLessThan(unfilteredTotal)
    expect(filtered.results.every((r) => r.overall_severity === 'moderate')).toBe(true)
    // The table shows exactly that response: no severity-less row remains.
    await expect(dataRows()).toHaveCount(filtered.results.length)
    for (let i = 0; i < filtered.results.length; i++) {
      await expect(dataRows().nth(i)).toContainText('Moderate')
    }

    // Clear the filter back to "all".
    await page.locator('[aria-label="Filter by severity"]').click()
    await page.getByRole('option', { name: 'All severities' }).click()
    await expect(page).not.toHaveURL(/severity=/)

    // --- Search by filename -----------------------------------------------
    await page.locator('#history-search').fill('sample_coldstart_smoking')
    await page.waitForTimeout(400) // debounce
    await expect(page).toHaveURL(/search=sample_coldstart_smoking/)
    const searchRows = dataRows()
    await expect(searchRows).not.toHaveCount(0)
    const count = await searchRows.count()
    for (let i = 0; i < count; i++) {
      await expect(searchRows.nth(i)).toContainText('sample_coldstart_smoking')
    }
    await page.locator('#history-search').fill('')
    await page.waitForTimeout(400)
    await expect(page).not.toHaveURL(/search=/)
    await page.waitForLoadState('networkidle')

    // --- Pagination ---------------------------------------------------------
    await expect(page.getByText(/page 1 of/i)).toBeVisible()
    const nextBtn = page.getByRole('button', { name: 'Next' })
    await expect(nextBtn).toBeEnabled()
    const firstPageFirstRowText = await dataRows().first().textContent()
    await nextBtn.click()
    await expect(page).toHaveURL(/page=2/)
    await expect(page.getByText(/page 2 of/i)).toBeVisible()
    // The table keeps the old rows until page 2 lands, so poll rather than
    // read once.
    await expect
      .poll(async () => dataRows().first().textContent(), { message: 'page 2 should show different rows than page 1' })
      .not.toEqual(firstPageFirstRowText)

    const prevBtn = page.getByRole('button', { name: 'Prev' })
    await prevBtn.click()
    // Defaults are intentionally not written to the URL: page 1 means no page param.
    await expect(page.getByText(/page 1 of/i)).toBeVisible()
    await expect(page).not.toHaveURL(/page=/)

    // --- Click through to an analysis detail --------------------------------
    await dataRows().first().getByRole('link', { name: 'View' }).click()
    await page.waitForURL(/\/analysis\/.+/)
    await expect(page.getByRole('heading', { name: 'Analysis', exact: true })).toBeVisible()
  })
})
