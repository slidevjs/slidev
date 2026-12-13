import type { Locator } from '@playwright/test'
import { expect, test } from '@playwright/test'

function getInlineStyle(locator: Locator) {
  return locator.evaluate((el) => {
    const style = (el as HTMLElement | SVGElement).style
    return {
      left: style.left,
      top: style.top,
      width: style.width,
      height: style.height,
    }
  })
}

async function getRect(locator: Locator) {
  return locator.evaluate((el) => {
    const { left, top, width, height } = el.getBoundingClientRect()
    return { left, top, width, height }
  })
}

test.describe('Draggable elements', () => {
  for (const suffix of ['', '?print']) {
    test(`positions content-sized elements${suffix ? ' in print mode' : ''}`, async ({ page }) => {
      await page.goto(`/automatic-drag-width${suffix}`)

      await expect.poll(() => getInlineStyle(page.locator('#drag-directive'))).toEqual({
        left: '96px',
        top: '144px',
        width: '',
        height: '',
      })

      await expect.poll(() => getInlineStyle(page.locator('#drag-component'))).toMatchObject({
        left: '120px',
        top: '300px',
      })

      await expect.poll(() => getInlineStyle(page.locator('#drag-frontmatter'))).toMatchObject({
        left: '400px',
        width: '120px',
        height: '60px',
      })

      await expect.poll(() => getInlineStyle(page.locator('#drag-fixed'))).toMatchObject({
        width: '100px',
        top: '300px',
      })
    })
  }

  test('keeps the drag box aligned as content grows and shrinks', async ({ page }) => {
    await page.setViewportSize({ width: 780, height: 440 })
    await page.goto('/automatic-drag-width')

    const component = page.locator('#drag-component')
    const control = page.locator('#drag-control-container')

    await component.dblclick()
    await expect(control).toBeVisible()

    const initialWidth = await component.evaluate(el => (el as HTMLElement).offsetWidth)

    async function expectDragBoxAligned() {
      await expect.poll(async () => {
        const rect = await getRect(component)
        const box = await getRect(control)
        return Math.max(
          Math.abs(box.left - rect.left),
          Math.abs(box.top - rect.top),
          Math.abs(box.width - rect.width),
          Math.abs(box.height - rect.height),
        )
      }).toBeLessThanOrEqual(1)
    }

    await expectDragBoxAligned()

    const grownWidth = await component.evaluate((el) => {
      el.textContent = 'A longer string that changes the content width'
      return (el as HTMLElement).offsetWidth
    })
    expect(grownWidth).toBeGreaterThan(initialWidth)
    await expectDragBoxAligned()

    const shrunk = await component.evaluate((el) => {
      const htmlEl = el as HTMLElement
      htmlEl.textContent = 'Short'
      return {
        offsetWidth: htmlEl.offsetWidth,
        left: htmlEl.style.left,
        top: htmlEl.style.top,
      }
    })
    expect(shrunk.offsetWidth).toBeLessThan(initialWidth)
    expect(shrunk.left).toBe('120px')
    expect(shrunk.top).toBe('300px')
    await expectDragBoxAligned()
  })

  test('aligns the drag box and allows keyboard movement for an SVG with automatic height', async ({ page }) => {
    await page.setViewportSize({ width: 780, height: 440 })
    await page.route('**/__slidev/slides/*.json', (route) => {
      if (route.request().method() === 'POST')
        return route.fulfill({ status: 200, contentType: 'application/json', body: 'null' })
      return route.continue()
    })
    await page.goto('/automatic-drag-width')

    const svg = page.locator('#drag-svg')
    const control = page.locator('#drag-control-container')

    await svg.dblclick()
    await expect(control).toBeVisible()

    const initialRect = await getRect(svg)

    await expect.poll(async () => {
      const box = await getRect(control)
      return Math.max(
        Math.abs(box.top - initialRect.top),
        Math.abs(box.height - initialRect.height),
      )
    }).toBeLessThanOrEqual(1)

    await page.keyboard.down('ArrowDown')
    try {
      await expect.poll(async () => (await getRect(svg)).top).toBeGreaterThan(initialRect.top)
    }
    finally {
      await page.keyboard.up('ArrowDown')
    }
  })
})
