import { expect, test } from '@playwright/test'
import { revealNavControls, waitForSlideReady } from './helpers/nav'

test.describe('Drawing mode', () => {
  test('enables drawing toolbar, draws a stroke, and supports undo, redo, and clear', async ({ page }) => {
    await page.goto('/1')
    await waitForSlideReady(page)

    const nav = await revealNavControls(page)
    await nav.getByTitle('Show drawing toolbar').click()

    await expect(page.getByTitle('Draw with stylus')).toBeVisible()

    const svg = page.locator('#slide-content > svg.touch-none')
    await expect(svg).toBeVisible()

    // Ensure canvas starts clean
    const deleteButton = page.getByTitle('Delete')
    const initialPaths = await svg.locator('path').count()
    if (initialPaths > 0) {
      await deleteButton.click()
      await expect(svg.locator('path')).toHaveCount(0)
    }

    // Draw a stroke across the slide
    const box = await svg.boundingBox()
    expect(box).not.toBeNull()
    const startX = box!.x + box!.width * 0.3
    const startY = box!.y + box!.height * 0.4
    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await page.mouse.move(startX + 120, startY + 60, { steps: 5 })
    await page.mouse.up()

    await expect(svg.locator('path')).toHaveCount(1)

    // Undo removes the stroke
    await page.getByTitle('Undo').click()
    await expect(svg.locator('path')).toHaveCount(0)

    // Redo restores the stroke
    await page.getByTitle('Redo').click()
    await expect(svg.locator('path')).toHaveCount(1)

    // Delete clears all strokes
    await deleteButton.click()
    await expect(svg.locator('path')).toHaveCount(0)

    // Close drawing toolbar
    await page.getByTitle('Drawing unpinned').click()
    await expect(page.getByTitle('Draw with stylus')).toHaveCount(0)
  })

  test('keeps drawing shortcuts inactive while the quick overview is open', async ({ page }) => {
    await page.goto('/1')
    await waitForSlideReady(page)

    const nav = await revealNavControls(page)
    await nav.getByTitle('Show drawing toolbar').click()
    const svg = page.locator('#slide-content > svg.touch-none')
    await expect(svg).toBeVisible()
    const paths = svg.locator('path')
    if (await paths.count() > 0)
      await page.getByTitle('Delete').click()
    await expect(paths).toHaveCount(0)

    const box = await svg.boundingBox()
    expect(box).not.toBeNull()
    const x = box!.x + box!.width * 0.3
    const y = box!.y + box!.height * 0.4
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 120, y + 60, { steps: 5 })
    await page.mouse.up()
    await expect(paths).toHaveCount(1)

    const overview = page.locator('.quick-overview-container')
    await (await revealNavControls(page)).getByTitle('Show slide overview').click()
    await expect(overview).toBeVisible()
    await page.mouse.move(20, 20)
    await page.keyboard.press('c')
    await page.keyboard.press('Control+z')
    await expect(paths).toHaveCount(1)

    await page.keyboard.press('Escape')
    await expect(overview).toBeHidden()
    await expect(page.getByTitle('Draw with stylus')).toBeVisible()

    await page.keyboard.press('c')
    await expect(paths).toHaveCount(0)

    await (await revealNavControls(page)).getByTitle('Show slide overview').click()
    await expect(overview).toBeVisible()
    await page.mouse.move(20, 20)
    await page.keyboard.press('2')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/2')
    await expect(overview).toBeHidden()
    await expect(page.getByTitle('Draw with stylus')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.getByTitle('Draw with stylus')).toHaveCount(0)
  })

  test('blocks drawing input, pointer capture, and drawing shortcuts in embedded mode even when localStorage has drawing enabled', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('slidev-drawing-enabled', 'true')
    })

    await page.goto('/1?embedded')
    await waitForSlideReady(page)

    const svg = page.locator('#slide-content > svg')
    await expect(svg).toBeVisible()
    await expect(svg).toHaveClass(/pointer-events-none/)
    await expect(svg).not.toHaveClass(/touch-none/)

    // Mouse drag should not draw strokes
    const box = await svg.boundingBox()
    expect(box).not.toBeNull()
    const startX = box!.x + box!.width * 0.3
    const startY = box!.y + box!.height * 0.4
    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await page.mouse.move(startX + 120, startY + 60, { steps: 5 })
    await page.mouse.up()
    await expect(svg.locator('path')).toHaveCount(0)

    // Stylus/pen pointer events should also be ignored
    await page.evaluate(() => {
      const el = document.querySelector('#slide-content')!
      const rect = el.getBoundingClientRect()
      const init = { bubbles: true, pointerType: 'pen', pointerId: 1 }
      el.dispatchEvent(new PointerEvent('pointerdown', {
        ...init,
        clientX: rect.left + 100,
        clientY: rect.top + 100,
      }))
      window.dispatchEvent(new PointerEvent('pointermove', {
        ...init,
        clientX: rect.left + 220,
        clientY: rect.top + 160,
      }))
      window.dispatchEvent(new PointerEvent('pointerup', {
        ...init,
        clientX: rect.left + 220,
        clientY: rect.top + 160,
      }))
    })
    await expect(svg.locator('path')).toHaveCount(0)

    // Normal slide shortcuts like `d` (dark mode) should still work
    const wasDark = await page.locator('html').evaluate(el => el.classList.contains('dark'))
    await page.keyboard.press('d')
    await expect.poll(() => page.locator('html').evaluate(el => el.classList.contains('dark'))).toBe(!wasDark)
  })

  test('restores navigation when switching to Presenter mid-stroke', async ({ page }) => {
    await page.goto('/presenter/1')
    await page.getByTitle('Play Mode').click()
    await expect(page).toHaveURL('/1')
    await waitForSlideReady(page)

    const nav = await revealNavControls(page)
    await nav.getByTitle('Show drawing toolbar').click()
    const svg = page.locator('#slide-content > svg.touch-none')
    await svg.hover({
      position: { x: 200, y: 200 },
    })
    await page.mouse.down()
    await page.mouse.move(350, 300, { steps: 5 })
    await expect(nav.locator('..')).toHaveClass(/!pointer-events-none/)

    // Unmount the drawing layer before the stroke can finish.
    await page.goBack()
    await expect(page.locator('.grid-container')).toBeVisible()
    await page.mouse.up()
    await page.goForward()
    await expect(page).toHaveURL('/1')
    await waitForSlideReady(page)

    await (await revealNavControls(page)).getByTitle('Presenter Mode').click()
    await expect(page).toHaveURL('/presenter/1')
  })

  test('cleans up window keydown listeners across Play and Presenter route switches', async ({ page }) => {
    await page.addInitScript(() => {
      const bubbleListeners = new Set<EventListenerOrEventListenerObject>()
      const captureListeners = new Set<EventListenerOrEventListenerObject>()
      const originalAdd = window.addEventListener.bind(window)
      const originalRemove = window.removeEventListener.bind(window)

      function getSet(options?: boolean | EventListenerOptions) {
        const capture = typeof options === 'boolean'
          ? options
          : Boolean(options?.capture)
        return capture
          ? captureListeners
          : bubbleListeners
      }

      window.addEventListener = function (
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: boolean | AddEventListenerOptions,
      ) {
        if (type === 'keydown' && listener)
          getSet(options).add(listener)
        return originalAdd(type, listener as EventListenerOrEventListenerObject, options)
      } as typeof window.addEventListener

      window.removeEventListener = function (
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: boolean | EventListenerOptions,
      ) {
        if (type === 'keydown' && listener)
          getSet(options).delete(listener)
        return originalRemove(type, listener as EventListenerOrEventListenerObject, options)
      } as typeof window.removeEventListener

      ;(window as any).__getKeydownListenerCount = () => bubbleListeners.size + captureListeners.size
    })

    await page.goto('/1')
    await waitForSlideReady(page)

    const baselineCount = await page.evaluate(() => (window as any).__getKeydownListenerCount())
    expect(baselineCount).toBeGreaterThan(0)

    for (let i = 0; i < 3; i++) {
      const nav = await revealNavControls(page)
      await nav.getByTitle('Presenter Mode').click()
      await expect(page).toHaveURL('/presenter/1')
      await expect(page.locator('.grid-container')).toBeVisible()

      await page.getByTitle('Play Mode').click()
      await expect(page).toHaveURL('/1')
      await waitForSlideReady(page)
    }

    const finalCount = await page.evaluate(() => (window as any).__getKeydownListenerCount())
    expect(finalCount).toBe(baselineCount)

    // Drawing shortcuts still work after route switches
    const nav = await revealNavControls(page)
    await nav.getByTitle('Show drawing toolbar').click()
    await expect(page.getByTitle('Draw with stylus')).toBeVisible()

    await page.keyboard.press('r')
    await expect(page.getByTitle('Draw a rectangle')).not.toHaveClass(/shallow/)

    await page.keyboard.press('Escape')
    await expect(page.getByTitle('Draw with stylus')).toHaveCount(0)
  })

  test('does not toggle, pin, or move the drawing toolbar on Play view when used in Presenter mode', async ({ context }) => {
    const playPage = await context.newPage()
    const presenterPage = await context.newPage()

    await playPage.goto('/1')
    await waitForSlideReady(playPage)

    await presenterPage.goto('/presenter/1')
    await expect(presenterPage.locator('.grid-container')).toBeVisible()
    await waitForSlideReady(presenterPage)

    const playSvg = playPage.locator('#slide-content > svg')
    const presenterSvg = presenterPage.locator('#slide-content > svg')
    await expect(playSvg).toHaveClass(/pointer-events-none/)
    await expect(playPage.getByTitle('Draw with stylus')).toHaveCount(0)

    // Ensure canvas starts clean
    await presenterPage.getByTitle('Show drawing toolbar').click()
    await expect(presenterPage.getByTitle('Draw with stylus')).toBeVisible()
    await expect(presenterSvg).toHaveClass(/touch-none/)

    const deleteButton = presenterPage.getByTitle('Delete')
    if (await presenterSvg.locator('path').count() > 0) {
      await deleteButton.click()
      await expect(presenterSvg.locator('path')).toHaveCount(0)
    }

    // Play view must ignore Presenter's localStorage change and keep drawing disabled
    await expect.poll(() => playPage.evaluate(() => localStorage.getItem('slidev-drawing-enabled'))).toBe('true')
    await expect(playPage.getByTitle('Draw with stylus')).toHaveCount(0)
    await expect(playSvg).toHaveClass(/pointer-events-none/)
    await expect(playSvg).not.toHaveClass(/touch-none/)

    // Drawn strokes still sync live to Play view even while Play's toolbar stays closed
    const svgBox = await presenterSvg.boundingBox()
    expect(svgBox).not.toBeNull()
    const startX = svgBox!.x + svgBox!.width * 0.3
    const startY = svgBox!.y + svgBox!.height * 0.4
    await presenterPage.mouse.move(startX, startY)
    await presenterPage.mouse.down()
    await presenterPage.mouse.move(startX + 120, startY + 60, { steps: 5 })
    await presenterPage.mouse.up()

    await expect(presenterSvg.locator('path')).toHaveCount(1)
    await expect(playSvg.locator('path')).toHaveCount(1)

    await deleteButton.click()
    await expect(presenterSvg.locator('path')).toHaveCount(0)
    await expect(playSvg.locator('path')).toHaveCount(0)

    // Pinning and closing active drawing in Presenter must not pin the toolbar on Play view
    await presenterPage.getByTitle('Pin drawing').click()
    await expect.poll(() => playPage.evaluate(() => localStorage.getItem('slidev-drawing-pinned'))).toBe('true')
    await presenterPage.getByTitle('Drawing pinned').click()
    await expect(presenterPage.getByTitle('Draw with stylus')).toBeVisible()
    await expect(playPage.getByTitle('Draw with stylus')).toHaveCount(0)
    await presenterPage.getByTitle('Unpin drawing').click()
    await expect(presenterPage.getByTitle('Draw with stylus')).toHaveCount(0)

    // Dragging the toolbar in Presenter must not move Play's toolbar when Play also opens it
    await presenterPage.getByTitle('Show drawing toolbar').click()
    await expect(presenterPage.getByTitle('Draw with stylus')).toBeVisible()

    const playNav = await revealNavControls(playPage)
    await playNav.getByTitle('Show drawing toolbar').click()
    const playToolbar = playPage.getByTitle('Draw with stylus').locator('..')
    await expect(playToolbar).toBeVisible()
    const initialPlayBox = await playToolbar.boundingBox()
    expect(initialPlayBox).not.toBeNull()

    const presenterToolbar = presenterPage.getByTitle('Draw with stylus').locator('..')
    const presenterBox = await presenterToolbar.boundingBox()
    expect(presenterBox).not.toBeNull()
    await presenterPage.mouse.move(presenterBox!.x + 3, presenterBox!.y + 3)
    await presenterPage.mouse.down()
    await presenterPage.mouse.move(presenterBox!.x + 150, presenterBox!.y + 90, { steps: 5 })
    await presenterPage.mouse.up()

    await expect.poll(async () => {
      const box = await presenterToolbar.boundingBox()
      return box
        ? Math.round(box.x - presenterBox!.x)
        : 0
    }).toBeGreaterThan(100)

    const updatedPlayBox = await playToolbar.boundingBox()
    expect(updatedPlayBox).not.toBeNull()
    expect(Math.abs(updatedPlayBox!.x - initialPlayBox!.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(updatedPlayBox!.y - initialPlayBox!.y)).toBeLessThanOrEqual(1)

    await playPage.close()
    await presenterPage.close()
  })
})
