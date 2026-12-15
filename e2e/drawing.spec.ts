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
})
