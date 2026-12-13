import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

async function stepThroughAllSlides(page: Page, maxSteps = 200) {
  for (let i = 0; i < maxSteps; i++) {
    const oldUrl = page.url()
    await page.keyboard.press('ArrowRight')
    try {
      await expect.poll(() => page.url(), { timeout: 600 }).not.toBe(oldUrl)
    }
    catch {
      break
    }
  }
}

function collectPageErrors(page: Page) {
  const errors: Error[] = []
  page.on('pageerror', (error) => {
    // Headless Chromium rejects Wake Lock requests without user gesture / permission
    if (error.name === 'NotAllowedError' && error.message.includes('Wake Lock'))
      return
    errors.push(error)
  })
  return errors
}

test.describe('Smoke test', () => {
  test('should throw no error in Play mode', async ({ page }) => {
    const errors = collectPageErrors(page)

    await page.goto('/1')
    await expect(page.locator('#slide-content')).toBeVisible()
    await stepThroughAllSlides(page)

    expect(errors).toEqual([])
  })

  test('should throw no error in Presenter mode', async ({ page }) => {
    const errors = collectPageErrors(page)

    await page.goto('/presenter/1')
    await expect(page.locator('.grid-container')).toBeVisible()
    await stepThroughAllSlides(page)

    expect(errors).toEqual([])
  })

  test('should throw no error in Overview page', async ({ page }) => {
    const errors = collectPageErrors(page)

    await page.goto('/overview')
    await expect(page.locator('.overview-slide-block').first()).toBeVisible()

    expect(errors).toEqual([])
  })

  test('should throw no error in Entry page', async ({ page }) => {
    const errors = collectPageErrors(page)

    await page.goto('/entry')
    await expect(page.getByRole('link', { name: 'Slides' })).toBeVisible()

    expect(errors).toEqual([])
  })
})
