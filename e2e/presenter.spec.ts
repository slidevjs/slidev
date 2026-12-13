import { expect, test } from '@playwright/test'
import { waitForSlideReady } from './helpers/nav'

test.describe('Presenter mode and live sync', () => {
  test('renders speaker notes and cycles presenter layouts', async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('slidev-presenter-layout', '1')
    })

    await page.goto('/presenter/1')
    await expect(page.locator('.grid-container')).toBeVisible()

    // Shows speaker notes for Slide 1
    await expect(page.locator('.grid-section.note')).toContainText('Speaker notes for Page 1')

    // Advancing updates notes to Slide 2
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL('/presenter/2')
    await expect(page.locator('.grid-section.note')).toContainText('Speaker notes for Page 2')

    // Cycles layouts 1 -> 2 -> 3 -> 1 via toolbar button
    const layoutButton = page.getByTitle('Toggle Presenter Layout')
    await expect(layoutButton).toContainText('1')

    await layoutButton.click()
    await expect(layoutButton).toContainText('2')
    await expect.poll(() => page.evaluate(() => localStorage.getItem('slidev-presenter-layout'))).toBe('2')

    await layoutButton.click()
    await expect(layoutButton).toContainText('3')
    await expect.poll(() => page.evaluate(() => localStorage.getItem('slidev-presenter-layout'))).toBe('3')

    await layoutButton.click()
    await expect(layoutButton).toContainText('1')
    await expect.poll(() => page.evaluate(() => localStorage.getItem('slidev-presenter-layout'))).toBe('1')
  })

  test('syncs navigation from Presenter to Play viewer and Notes viewer', async ({ context }) => {
    const playPage = await context.newPage()
    const presenterPage = await context.newPage()
    const notesPage = await context.newPage()

    await playPage.goto('/1')
    await waitForSlideReady(playPage)

    await presenterPage.goto('/presenter/1')
    await expect(presenterPage.locator('.grid-container')).toBeVisible()

    await notesPage.goto('/notes')
    await expect(notesPage.getByText('Speaker notes for Page 1')).toBeVisible()

    // Navigate forward in Presenter mode -> Play and Notes tabs follow automatically
    await presenterPage.keyboard.press('ArrowRight')
    await expect(presenterPage).toHaveURL('/presenter/2')
    await expect(playPage).toHaveURL(/\/2(\?clicks=0)?$/)
    await expect(notesPage.getByText('Speaker notes for Page 2')).toBeVisible()

    // Navigate forward from Play viewer -> Presenter and Notes tabs follow automatically
    await playPage.bringToFront()
    await playPage.keyboard.press('ArrowRight')
    await expect(playPage).toHaveURL('/3')
    await expect(presenterPage).toHaveURL(/\/presenter\/3(\?clicks=0)?$/)
    await expect(notesPage.getByText('No notes for Slide 3.')).toBeVisible()

    await playPage.close()
    await presenterPage.close()
    await notesPage.close()
  })
})
