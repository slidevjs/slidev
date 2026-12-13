import { expect, test } from '@playwright/test'
import { startBasePathServer, stopBasePathServer } from './helpers/base-path-server'

test.describe('Base path deployment', () => {
  test.afterAll(async () => {
    await stopBasePathServer()
  })

  // `history` (#2629) and `hash` (#2622) both regressed in 52.16.0: navigation
  // duplicated the `--base` into the pushed path. Guard both router modes.
  for (const [routerMode, slidePath] of [
    ['history', ''],
    ['hash', '#/'],
  ] as const) {
    test(`keeps slide navigation relative to the router base (${routerMode} mode)`, async ({ page }) => {
      // Building the fixture can take a while, especially on CI
      test.setTimeout(300_000)

      const url = await startBasePathServer(routerMode)
      await page.goto(`${url}${slidePath}1`)
      await expect(page.locator('#page-root > #slide-container > #slide-content')).toBeVisible()
      await page.keyboard.press('ArrowRight')
      await expect(page).toHaveURL(`${url}${slidePath}2`)
    })
  }
})
