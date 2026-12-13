import { expect, test } from '@playwright/test'
import { goPage, waitForSlideReady } from './helpers/nav'

test.describe('Navigation, shortcuts, and theme', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/1')
    await waitForSlideReady(page)
  })

  test('supports Space, Shift+Space, Shift+Arrow, and PageUp/PageDown shortcuts', async ({ page }) => {
    await goPage(page, 6)

    // Space advances clicks, Shift+Space goes back
    await page.keyboard.press('Space')
    await expect(page).toHaveURL('/6?clicks=1')

    await page.keyboard.press('Shift+Space')
    await expect(page).toHaveURL('/6')

    // Shift+ArrowRight skips all remaining clicks and jumps straight to the next slide
    await page.keyboard.press('Shift+ArrowRight')
    await expect(page).toHaveURL('/7')

    // Shift+ArrowLeft jumps straight to the previous slide
    await page.keyboard.press('Shift+ArrowLeft')
    await expect(page).toHaveURL('/6')

    // PageDown / PageUp step clicks
    await page.keyboard.press('PageDown')
    await expect(page).toHaveURL('/6?clicks=1')

    await page.keyboard.press('PageUp')
    await expect(page).toHaveURL('/6')
  })

  test('navigates slides via NavControls toolbar buttons', async ({ page }) => {
    const nav = page.locator('nav')
    await nav.hover()

    const prevButton = nav.getByTitle('Go to previous slide')
    const nextButton = nav.getByTitle('Go to next slide')

    await expect(prevButton).toHaveClass(/\bdisabled\b/)
    await expect(nextButton).not.toHaveClass(/\bdisabled\b/)

    await nextButton.click()
    await expect(page).toHaveURL('/2')
    await expect(prevButton).not.toHaveClass(/\bdisabled\b/)

    await prevButton.click()
    await expect(page).toHaveURL('/1')
    await expect(prevButton).toHaveClass(/\bdisabled\b/)
  })

  test('supports Goto dialog fuzzy search by title and Escape dismissal', async ({ page }) => {
    await page.keyboard.press('g')
    const input = page.locator('#slidev-goto-input')
    await expect(input).toBeEnabled()
    await expect(input).toBeFocused()

    // Dismissing with Escape closes the dialog without changing slide
    await input.fill('5')
    await input.press('Escape')
    await expect(input).toBeDisabled()
    await expect(page).toHaveURL('/1')

    // Searching by slide title shows matching autocomplete item and jumps to it
    await page.keyboard.press('g')
    await expect(input).toBeEnabled()
    await input.fill('Sub page 1')

    const autocomplete = page.locator('#slidev-goto-dialog .autocomplete-list li')
    await expect(autocomplete.first()).toContainText('Sub page 1')
    await autocomplete.first().click()

    await expect(page).toHaveURL('/3')
    await expect(input).toBeDisabled()
  })

  test('toggles dark mode via shortcut and button and persists across reload', async ({ page }) => {
    const html = page.locator('html')
    const initialIsDark = await html.evaluate(el => el.classList.contains('dark'))
    const initialClass = initialIsDark ? /\bdark\b/ : /\blight\b/
    const toggledClass = initialIsDark ? /\blight\b/ : /\bdark\b/

    // Toggle via keyboard shortcut `d`
    await page.keyboard.press('d')
    await expect(html).toHaveClass(toggledClass)
    await expect(html).not.toHaveClass(initialClass)

    // Persists across reload via localStorage
    await page.reload()
    await waitForSlideReady(page)
    await expect(html).toHaveClass(toggledClass)

    // Toggle back via NavControls button
    const nav = page.locator('nav')
    await nav.hover()
    await nav.getByTitle(initialIsDark ? 'Switch to dark mode theme' : 'Switch to light mode theme').click()
    await expect(html).toHaveClass(initialClass)
  })
})
