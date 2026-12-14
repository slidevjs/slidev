import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { revealNavControls, waitForSlideReady } from './helpers/nav'

const VIEWPORTS = [
  { name: 'mobile-se', width: 375, height: 667 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 720 },
] as const

const ROUTES = [
  '/1',
  '/presenter/1',
  '/overview',
  '/notes',
  '/entry',
  '/clicker',
  '/export',
] as const

async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
}

async function expectWithinViewport(page: Page, locator: Locator, tolerance = 1) {
  const viewport = page.viewportSize()!
  await expect(locator).toBeVisible()
  await expect.poll(async () => {
    const box = await locator.boundingBox()
    if (!box)
      return false
    return box.x >= -tolerance
      && box.y >= -tolerance
      && box.x + box.width <= viewport.width + tolerance
      && box.y + box.height <= viewport.height + tolerance
  }).toBe(true)
}

test.describe('Responsive Web Design (RWD)', () => {
  for (const vp of VIEWPORTS) {
    test(`zero horizontal document overflow across routes at ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })

      for (const route of ROUTES) {
        await page.goto(route)
        if (route === '/1')
          await expect(page.locator('#slide-content')).toBeVisible({ timeout: 15_000 })
        else if (route === '/presenter/1')
          await expect(page.locator('.grid-container')).toBeVisible()
        else if (route === '/overview')
          await expect(page.locator('.overview-slide-block').first()).toBeVisible()
        else if (route === '/notes')
          await expect(page.locator('.notes-scroller')).toBeVisible()
        else if (route === '/entry')
          await expect(page.getByRole('link', { name: 'Slides' })).toBeVisible()
        else if (route === '/clicker')
          await expect(page.locator('.clicker-root')).toBeVisible()
        else if (route === '/export')
          await expect(page.getByText('Export as Vector File')).toBeVisible()

        await expectNoHorizontalOverflow(page)
      }
    })
  }

  for (const vp of VIEWPORTS.slice(0, 2)) {
    test(`floating controls and dialogs fit inside ${vp.name} (${vp.width}x${vp.height}) viewport`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/1')
      await waitForSlideReady(page)

      // NavControls stays inside viewport
      const nav = page.locator('#slide-container nav')
      await expectWithinViewport(page, nav)

      // Settings popover stays clamped inside viewport
      const moreOptions = nav.getByTitle('More Options')
      await moreOptions.click()
      await expectWithinViewport(page, page.locator('.z-menu').first())
      await moreOptions.click()

      // Goto dialog fits inside viewport without clipping left/right edges
      await page.locator('#slide-container').click({
        position: { x: 10, y: 10 },
      })
      await page.keyboard.press('g')
      const gotoInput = page.locator('#slidev-goto-input')
      await expect(gotoInput).toBeEnabled()
      await gotoInput.fill('Sub page')
      await expectWithinViewport(page, page.locator('#slidev-goto-dialog'))
      await gotoInput.press('Escape')

      // QuickOverview fits without horizontal overflow and action bar stays within bounds
      await page.keyboard.press('o')
      await expect(page.getByTitle('Close')).toBeVisible()
      await expectNoHorizontalOverflow(page)
      await expectWithinViewport(page, page.locator('.quick-overview-actions'))
      await page.keyboard.press('Escape')

      // DrawingControls fits inside viewport
      await nav.getByTitle('Show drawing toolbar').click()
      await expectWithinViewport(page, page.locator('div.fixed.z-nav').first())
      await page.getByTitle('Drawing unpinned').click()

      // RecordingDialog fits inside viewport with Cancel/Start reachable
      await page.setViewportSize({ width: 1280, height: 720 })
      await expect(nav.locator('..')).toHaveCSS('pointer-events', 'none')
      const desktopNav = await revealNavControls(page)
      await desktopNav.getByTitle('Record video').click()
      await expect(page.locator('.recording-dialog')).toBeVisible()

      await page.setViewportSize({ width: vp.width, height: vp.height })
      await expectWithinViewport(page, page.locator('.recording-dialog'))
      await expectWithinViewport(page, page.locator('.recording-dialog').getByRole('button', { name: 'Cancel' }))
      await expectWithinViewport(page, page.locator('.recording-dialog').getByRole('button', { name: 'Start' }))
      await page.locator('.recording-dialog').getByRole('button', { name: 'Cancel' }).click()
    })
  }

  test('stacks all 3 Presenter layouts cleanly on mobile while preserving desktop resizer layouts', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/presenter/1')
    await expect(page.locator('.grid-container')).toBeVisible()

    for (const layout of ['1', '2', '3'] as const) {
      await page.evaluate(l => localStorage.setItem('slidev-presenter-layout', l), layout)
      await page.reload()
      await expect(page.locator('.grid-container')).toBeVisible()

      await expectNoHorizontalOverflow(page)
      await expectWithinViewport(page, page.locator('.grid-section.main'))
      await expectWithinViewport(page, page.locator('.grid-section.note'))
      await expectWithinViewport(page, page.locator('.grid-section.next'))
      await expectWithinViewport(page, page.locator('.grid-section.bottom'))

      // Stacked order: main -> note -> next -> bottom
      const mainBox = (await page.locator('.grid-section.main').boundingBox())!
      const noteBox = (await page.locator('.grid-section.note').boundingBox())!
      const nextBox = (await page.locator('.grid-section.next').boundingBox())!
      expect(noteBox.y).toBeGreaterThanOrEqual(mainBox.y + mainBox.height - 1)
      expect(nextBox.y).toBeGreaterThanOrEqual(noteBox.y + noteBox.height - 1)
    }

    // Desktop 1280x720 preserves wide side-by-side layout and resizer handles
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.evaluate(() => localStorage.setItem('slidev-presenter-layout', '1'))
    await page.reload()
    await expect(page.locator('.notes-vertical-resizer')).toBeAttached()
    const desktopMain = (await page.locator('.grid-section.main').boundingBox())!
    const desktopNote = (await page.locator('.grid-section.note').boundingBox())!
    expect(desktopNote.x).toBeGreaterThanOrEqual(desktopMain.x + desktopMain.width - 1)
  })

  test('renders /overview slide cards and speaker notes cleanly within mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/overview')
    await expect(page.locator('.overview-slide-block').first()).toBeVisible()

    await expectNoHorizontalOverflow(page)
    await expectWithinViewport(page, page.locator('#slide-1 .overview-slide-card'))
    await expect(page.getByText('Speaker notes for Page 1')).toBeVisible()
    await expectWithinViewport(page, page.locator('#slide-1 .overview-note'))
  })
})
