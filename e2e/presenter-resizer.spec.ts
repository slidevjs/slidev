import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const LAYOUT_KEY = 'slidev-presenter-layout'

async function visitPresenter(page: Page, layout: 1 | 2 | 3) {
  await page.addInitScript(([key, value]) => {
    window.localStorage.setItem(key, value)
  }, [
    LAYOUT_KEY,
    String(layout),
  ] as const)
  await page.goto('/presenter')
  await expect(page.locator('.grid-container')).toBeVisible()
}

test.describe('Presenter resizer', () => {
  test('shows proper resizer handles per layout', async ({ page }) => {
    // Start with a tall viewport so layout 1 is not in wide mode.
    await page.setViewportSize({ width: 900, height: 1200 })
    await visitPresenter(page, 1)

    await expect(page.locator('.note .notes-resizer')).toBeAttached()
    await expect(page.locator('.note .notes-row-resizer')).toBeAttached()
    await expect(page.locator('.next .notes-row-resizer')).toHaveCount(0)
    await expect(page.locator('.notes-vertical-resizer')).toHaveCount(0)

    // Switch to wide mode: unified vertical resizer should exist.
    await page.setViewportSize({ width: 1400, height: 900 })
    await expect(page.locator('.notes-vertical-resizer')).toBeAttached()
    await expect(page.locator('.note .notes-resizer')).toHaveCount(0)

    await visitPresenter(page, 2)

    await expect(page.locator('.note .notes-resizer')).toBeAttached()
    await expect(page.locator('.next .notes-row-resizer')).toBeAttached()
    await expect(page.locator('.note .notes-row-resizer')).toHaveCount(0)
    await expect(page.locator('.notes-vertical-resizer')).toHaveCount(0)

    await visitPresenter(page, 3)

    await expect(page.locator('.note .notes-resizer')).toHaveCount(0)
    await expect(page.locator('.note .notes-row-resizer')).toBeAttached()
    await expect(page.locator('.next .notes-row-resizer')).toHaveCount(0)
    await expect(page.locator('.notes-vertical-resizer')).toHaveCount(0)
    await expect(page.locator('.notes-vertical-resizer-left')).toBeAttached()
  })

  test('applies CSS variables for dynamic sizing', async ({ page }) => {
    await visitPresenter(page, 1)

    const style = await page.locator('.grid-container').getAttribute('style')
    expect(style).toContain('--slidev-presenter-notes-width')
    expect(style).toContain('--slidev-presenter-notes-row-size')
  })
})
