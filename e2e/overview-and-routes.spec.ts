import { expect, test } from '@playwright/test'
import { waitForSlideReady } from './helpers/nav'

test.describe('Overview and secondary routes', () => {
  test('opens and dismisses QuickOverview and jumps by clicking a slide card', async ({ page }) => {
    await page.goto('/1')
    await waitForSlideReady(page)

    const closeButton = page.getByTitle('Close')

    // Open with `o` and dismiss with Escape without navigating
    await page.keyboard.press('o')
    await expect(closeButton).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(closeButton).toBeHidden()
    await expect(page).toHaveURL('/1')

    // Open with backtick and click slide 5 preview card to jump directly
    await page.keyboard.press('`')
    await expect(closeButton).toBeVisible()

    await page.locator('div.inline-block', {
      has: page.locator('.slidev-page-5'),
    }).click()
    await expect(page).toHaveURL('/5')
    await expect(closeButton).toBeHidden()
  })

  test('renders dedicated /overview page with slides and notes', async ({ page }) => {
    await page.goto('/overview')

    await expect(page.locator('.overview-slide-block').first()).toBeVisible()
    expect(await page.locator('.overview-slide-block').count()).toBeGreaterThanOrEqual(20)
    await expect(page.locator('.slidev-page-1')).toBeVisible()
    await expect(page.getByText('Speaker notes for Page 1')).toBeVisible()
  })

  test('renders /entry page with working links to core views', async ({ page }) => {
    await page.goto('/entry')

    await expect(page.getByRole('link', { name: 'Slides' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Presenter' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Clicker' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Notes' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Overview' })).toBeVisible()

    await page.getByRole('link', { name: 'Slides' }).click()
    await expect(page).toHaveURL('/1')
    await waitForSlideReady(page)
  })

  test('renders /export page with all slides in print layout', async ({ page }) => {
    await page.goto('/export')

    await expect(page.getByText('Export as Vector File')).toBeVisible()
    await expect(page.locator('#export-content .print-slide-container').first()).toBeVisible()
    expect(await page.locator('#export-content .print-slide-container').count()).toBeGreaterThanOrEqual(20)
  })
})
