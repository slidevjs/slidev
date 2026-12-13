import { expect, test } from '@playwright/test'
import { waitForSlideReady } from './helpers/nav'

test.describe('Clicker mode', () => {
  test('syncs slides, v-clicks, speaker notes, timer, and reload state with Play and Presenter', async ({ context }) => {
    const playPage = await context.newPage()
    const presenterPage = await context.newPage()
    const clickerPage = await context.newPage()
    await clickerPage.setViewportSize({ width: 390, height: 844 })

    await playPage.goto('/1')
    await waitForSlideReady(playPage)

    await presenterPage.goto('/presenter/1')
    await expect(presenterPage.locator('.grid-container')).toBeVisible()

    await clickerPage.goto('/clicker')
    const nextButton = clickerPage.getByRole('button', { name: /Next/i })
    const prevButton = clickerPage.getByRole('button', { name: /Previous/i })
    await expect(nextButton).toBeVisible()
    await expect(prevButton).toBeDisabled()

    // Opening /clicker keeps Play and Presenter on slide 1
    await expect(playPage).toHaveURL('/1')
    await expect(presenterPage).toHaveURL('/presenter/1')

    // Next advances slide 1 -> slide 2 across Play and Presenter
    await nextButton.click()
    await expect(playPage).toHaveURL('/2')
    await expect(presenterPage).toHaveURL('/presenter/2')
    await expect(prevButton).toBeEnabled()

    // Reloading /clicker keeps Play and Presenter on slide 2
    await clickerPage.reload()
    await expect(nextButton).toBeVisible()
    await expect(playPage).toHaveURL('/2')
    await expect(presenterPage).toHaveURL('/presenter/2')

    // Speaker notes drawer displays current slide notes
    await clickerPage.getByRole('button', { name: 'Toggle speaker notes' }).click()
    await expect(clickerPage.getByText('Speaker notes for Page 2')).toBeVisible()
    await clickerPage.getByRole('button', { name: 'Close speaker notes' }).click()
    await expect(clickerPage.getByText('Speaker notes for Page 2')).toBeHidden()

    // Jump to Slide 6 (which has 6 v-clicks steps) and verify click-by-click stepping
    await playPage.goto('/6')
    await waitForSlideReady(playPage)
    await expect(presenterPage).toHaveURL('/presenter/6')
    await expect(clickerPage.locator('header')).toContainText('(0/6)')

    await nextButton.click()
    await expect(playPage).toHaveURL('/6?clicks=1')
    await expect(presenterPage).toHaveURL('/presenter/6?clicks=1')
    await expect(clickerPage.locator('header')).toContainText('(1/6)')

    // Keyboard shortcut advances click 1 -> click 2
    await clickerPage.keyboard.press('ArrowRight')
    await expect(playPage).toHaveURL('/6?clicks=2')
    await expect(presenterPage).toHaveURL('/presenter/6?clicks=2')
    await expect(clickerPage.locator('header')).toContainText('(2/6)')

    // Stepping into Slide 6 from Slide 5 via Clicker discovers clicksTotal=6 instead of skipping to Slide 7
    await playPage.goto('/5')
    await waitForSlideReady(playPage)
    await expect(clickerPage.locator('header')).toContainText('5/')

    await nextButton.click()
    await expect(playPage).toHaveURL('/6')
    await expect(clickerPage.locator('header')).toContainText('(0/6)')

    await nextButton.click()
    await expect(playPage).toHaveURL('/6?clicks=1')
    await expect(presenterPage).toHaveURL('/presenter/6?clicks=1')

    // Stepping back from Slide 7 -> Slide 6 lands on Slide 6's final click (6/6), then steps back to 5/6
    await playPage.goto('/7')
    await waitForSlideReady(playPage)
    await expect(clickerPage.locator('header')).toContainText('7/')

    await prevButton.click()
    await expect(playPage).toHaveURL('/6?clicks=6')
    await expect(presenterPage).toHaveURL('/presenter/6?clicks=6')
    await expect(clickerPage.locator('header')).toContainText('(6/6)')

    await prevButton.click()
    await expect(playPage).toHaveURL('/6?clicks=5')
    await expect(presenterPage).toHaveURL('/presenter/6?clicks=5')
    await expect(clickerPage.locator('header')).toContainText('(5/6)')

    // Timer toggle button starts and pauses the shared timer
    const timerButton = clickerPage.getByRole('button', { name: 'Toggle timer' })
    await expect(timerButton).toContainText('-:--')
    await timerButton.click()
    await expect(timerButton).toContainText(/\d+:\d{2}/)

    await clickerPage.close()
    await presenterPage.close()
    await playPage.close()
  })
})
