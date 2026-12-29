import type { BrowserContext } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { goPage, revealNavControls, waitForSlideReady } from './helpers/nav'

async function allowClipboardSoCopyingKeepsFocus(context: BrowserContext, browserName: string) {
  if (browserName === 'chromium')
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
}

function swallowButtonBlurAsFirefoxDoesOnRemoval() {
  addEventListener('blur', e => e.target instanceof HTMLButtonElement && e.stopImmediatePropagation(), true)
}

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
    const nav = await revealNavControls(page)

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

  for (const view of ['', '/presenter']) {
    test(`keeps shortcuts working after a mouse click on a slide button or link (${view || 'play'})`, async ({ page, context, browserName }) => {
      await allowClipboardSoCopyingKeepsFocus(context, browserName)

      for (const key of ['ArrowRight', 'Space', 'PageDown']) {
        await page.goto(`${view}/2`)
        await page.locator('#slideshow .slidev-page-2 .slidev-code-copy').click()
        await page.keyboard.press(key)
        await expect(page).toHaveURL(`${view}/3`)
      }

      await page.goto(`${view}/nav-controls-links`)
      await page.locator('#slideshow .e2e-corner-link').click()
      await expect(page).toHaveURL(/#corner-clicked$/)
      await page.keyboard.press('PageUp')
      await expect(page).not.toHaveURL(/nav-controls-links/)

      await page.goto(`${view}/nav-controls-links`)
      const button = page.locator('#slideshow .e2e-bottom-left-button')
      await button.click()
      await button.evaluate(el => delete el.dataset.clicked)
      await page.keyboard.press('Shift+Space')
      await expect(page).not.toHaveURL(/nav-controls-links/)
      await expect(button).not.toHaveAttribute('data-clicked')
    })
  }

  test('leaves a slide button reached with Tab to Space and Enter', async ({ page }) => {
    for (const view of ['', '/presenter']) {
      await page.goto(`${view}/nav-controls-links`)
      const button = page.locator('#slideshow .e2e-bottom-left-button')
      await expect(button).toBeVisible()
      for (let i = 0; i < 40 && !await button.evaluate(el => el === document.activeElement); i++)
        await page.keyboard.press('Tab')

      for (const key of ['Space', 'Enter']) {
        await button.evaluate(el => delete el.dataset.clicked)
        await page.keyboard.press(key)
        await expect(button).toHaveAttribute('data-clicked', 'true')
      }
      await page.keyboard.press('ArrowLeft')
      await expect(button).toBeFocused()
      await expect(page).toHaveURL(`${view}/nav-controls-links`)
    }
  })

  test('leaves focus and Enter to a clicked slide button', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'a click does not focus a button in WebKit')
    await page.goto('/nav-controls-links')
    const button = page.locator('#slideshow .e2e-bottom-left-button')
    await button.click()
    await page.keyboard.press('x')
    await expect(button).toBeFocused()
    for (let i = 0; i < 2; i++) {
      await button.evaluate(el => delete el.dataset.clicked)
      await page.keyboard.press('Enter')
      await expect(button).toHaveAttribute('data-clicked', 'true')
    }
    await expect(page).toHaveURL('/nav-controls-links')
  })

  test('leaves a key to the clicked slide button that handles it', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'a click does not focus a button in WebKit')
    await page.goto('/nav-controls-links')
    const button = page.locator('#slideshow .e2e-bottom-left-button')
    await button.evaluate(el => el.addEventListener('keydown', e => (e as KeyboardEvent).key === 'ArrowLeft' && e.preventDefault()))
    await button.click()
    await page.keyboard.press('ArrowLeft')
    await expect(button).toBeFocused()
    await expect(page).toHaveURL('/nav-controls-links')
    await page.keyboard.press('PageUp')
    await expect(page).not.toHaveURL(/nav-controls-links/)
  })

  test('Enter in the overview does not click the slide button clicked before', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'a click does not focus a button in WebKit')
    await page.goto('/nav-controls-links')
    const button = page.locator('#slideshow .e2e-bottom-left-button')
    await button.click()
    await button.evaluate(el => delete el.dataset.clicked)
    await page.keyboard.press('o')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await expect(page).not.toHaveURL(/nav-controls-links/)
    await expect(button).not.toHaveAttribute('data-clicked')
  })

  test('keeps shortcuts working after a slide button removes itself', async ({ page }) => {
    await page.addInitScript(swallowButtonBlurAsFirefoxDoesOnRemoval)
    await page.goto('/nav-controls-links')
    const button = page.locator('#slideshow .e2e-bottom-left-button')
    await button.evaluate(el => el.addEventListener('click', () => el.remove()))
    await button.click()
    await expect(button).toHaveCount(0)
    await page.keyboard.press('PageUp')
    await expect(page).not.toHaveURL(/nav-controls-links/)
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
    const nav = await revealNavControls(page)
    await nav.getByTitle(initialIsDark ? 'Switch to dark mode theme' : 'Switch to light mode theme').click()
    await expect(html).toHaveClass(initialClass)
  })

  test('does not block bottom-left slide links and buttons while auto-hide NavControls is hidden', async ({ page }) => {
    await page.goto('/nav-controls-links')
    await waitForSlideReady(page)

    const navWrapper = page.locator('#slide-container nav').locator('..')

    // Bottom-left link positioned under the nav bar area stays clickable without revealing NavControls
    const bottomLeftLink = page.locator('#slideshow .e2e-bottom-left-link')
    await expect(bottomLeftLink).toBeVisible()
    await bottomLeftLink.hover()
    await expect(navWrapper).toHaveCSS('opacity', '0')
    await expect(navWrapper).toHaveCSS('pointer-events', 'none')
    await bottomLeftLink.click()
    await expect(page).toHaveURL(/#bottom-left-clicked$/)

    // Even a link inside the bottom-left corner trigger zone stays clickable
    const cornerLink = page.locator('#slideshow .e2e-corner-link')
    await cornerLink.hover()
    await expect(navWrapper).toHaveCSS('opacity', '0')
    await expect(navWrapper).toHaveCSS('pointer-events', 'none')
    await cornerLink.click()
    await expect(page).toHaveURL(/#corner-clicked$/)

    // Bottom-left button stays clickable without revealing NavControls
    const bottomLeftButton = page.locator('#slideshow .e2e-bottom-left-button')
    await bottomLeftButton.hover()
    await expect(navWrapper).toHaveCSS('opacity', '0')
    await expect(navWrapper).toHaveCSS('pointer-events', 'none')
    await bottomLeftButton.click()
    await expect(bottomLeftButton).toHaveAttribute('data-clicked', 'true')

    // Hovering empty bottom-left corner reveals NavControls cleanly
    const nav = await revealNavControls(page)
    await nav.getByTitle('Go to previous slide').click()
    await expect(page).toHaveURL('/v-click-display-none?clicks=3')

    // Keyboard focus also reveals NavControls
    await page.mouse.move(640, 200)
    await expect(navWrapper).toHaveCSS('opacity', '0')
    await nav.getByTitle('Go to previous slide').focus()
    await expect(navWrapper).toHaveCSS('opacity', '1')
    await expect(navWrapper).toHaveCSS('pointer-events', 'auto')
  })

  test('keeps NavControls open smoothly across buttons, menus, and teleported floating poppers', async ({ page }) => {
    const navWrapper = page.locator('#slide-container nav').locator('..')
    const containerBox = (await page.locator('#slide-container').boundingBox())!

    // Sweep rapidly into the corner with multiple steps (guards against same-frame flicker)
    await page.mouse.move(containerBox.x + 120, containerBox.y + containerBox.height - 120)
    await page.mouse.move(containerBox.x + 8, containerBox.y + containerBox.height - 8, { steps: 10 })
    await expect(navWrapper).toHaveCSS('pointer-events', 'auto')
    await expect(navWrapper).toHaveCSS('opacity', '1')

    // Move across toolbar buttons to More Options without collapsing
    const moreOptions = page.locator('nav').getByTitle('More Options')
    const moreBox = (await moreOptions.boundingBox())!
    await page.mouse.move(moreBox.x + moreBox.width / 2, moreBox.y + moreBox.height / 2, { steps: 8 })
    await expect(navWrapper).toHaveCSS('pointer-events', 'auto')
    await expect(navWrapper).toHaveCSS('opacity', '1')

    // Open Settings MenuButton and move pointer up into the menu
    await moreOptions.click()
    const invertLabel = navWrapper.getByText('Invert')
    await expect(invertLabel).toBeVisible()
    const invertBox = (await invertLabel.boundingBox())!
    await page.mouse.move(invertBox.x + invertBox.width / 2, invertBox.y + invertBox.height / 2, { steps: 5 })
    await expect(navWrapper).toHaveCSS('opacity', '1')
    await expect(invertLabel).toBeVisible()

    // Simulate moving into a teleported floating-vue popper (.v-popper__popper on document.body)
    await page.evaluate(() => {
      const popper = document.createElement('div')
      popper.id = 'e2e-test-popper'
      popper.className = 'v-popper__popper v-popper__popper--shown'
      popper.style.cssText = 'position:fixed;left:220px;bottom:80px;width:120px;height:60px;z-index:9999;background:#fff;'
      document.body.appendChild(popper)
    })
    try {
      // Close Settings first so only the floating popper keeps NavControls open on leave
      await moreOptions.click()
      await expect(invertLabel).toHaveCount(0)

      const popperBox = (await page.locator('#e2e-test-popper').boundingBox())!
      await page.mouse.move(moreBox.x + moreBox.width / 2, moreBox.y + moreBox.height / 2)
      await page.mouse.move(popperBox.x + popperBox.width / 2, popperBox.y + popperBox.height / 2)
      await expect(navWrapper).toHaveCSS('pointer-events', 'auto')
      await expect(navWrapper).toHaveCSS('opacity', '1')
    }
    finally {
      await page.evaluate(() => document.getElementById('e2e-test-popper')?.remove())
    }

    // Moving away onto the slide hides NavControls again
    await page.mouse.move(containerBox.x + containerBox.width / 2, containerBox.y + containerBox.height / 2)
    await expect(navWrapper).toHaveCSS('opacity', '0')
    await expect(navWrapper).toHaveCSS('pointer-events', 'none')
  })

  test('preserves full-width persistNav on vertical viewports', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 900 })
    const container = page.locator('#slide-container')
    const navWrapper = page.locator('#slide-container nav').locator('..')

    await expect(navWrapper).toHaveCSS('opacity', '1')
    await expect(navWrapper).toHaveCSS('pointer-events', 'auto')

    const containerBox = (await container.boundingBox())!
    const navBox = (await navWrapper.boundingBox())!
    expect(Math.abs(navBox.width - containerBox.width)).toBeLessThanOrEqual(1)
  })
})

test.describe('Touch on the black area around the slide', () => {
  // A portrait screen has black bars above and below the slide
  test.use({
    viewport: { width: 400, height: 800 },
    hasTouch: true,
  })

  test.beforeEach(async ({ page }) => {
    await page.goto('/4')
    await waitForSlideReady(page)
  })

  test('a tap or a mouse click navigates to the side it lands on', async ({ page }) => {
    await page.touchscreen.tap(300, 700)
    await expect(page).toHaveURL('/5')
    await page.touchscreen.tap(100, 700)
    await expect(page).toHaveURL('/4')
    await page.mouse.click(300, 700)
    await expect(page).toHaveURL('/5')
  })

  test('a swipe navigates once, in the swipe direction', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...xs: number[]) => cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: xs.map(x => ({ x, y: 700 })),
    })
    const swipe = async (from: number, to: number) => {
      await touch('touchStart', from)
      await touch('touchMove', to)
      await touch('touchEnd')
    }

    // Each swipe starts on the side where a tap would go the other way
    await swipe(250, 390)
    await expect(page).toHaveURL('/3')
    await swipe(150, 10)
    await expect(page).toHaveURL('/4')

    // A finger that slips during a tap still counts as a tap
    await swipe(300, 280)
    await expect(page).toHaveURL('/5')
  })
})
