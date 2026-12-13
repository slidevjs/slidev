import { expect, test } from '@playwright/test'

test.describe('Image layouts', () => {
  const slides = [
    { alias: 'image-left-30', side: 'left', width: '30%' },
    { alias: 'image-right-30', side: 'right', width: '30%' },
    { alias: 'image-left-default', side: 'left', width: '50%' },
    { alias: 'image-right-default', side: 'right', width: '50%' },
    { alias: 'image-left-320px', side: 'left', width: '320px' },
    { alias: 'image-right-320px', side: 'right', width: '320px' },
  ] as const

  for (const { alias, side, width } of slides) {
    test(`shows a ${width} image column on the ${side}`, async ({ page }) => {
      await page.setViewportSize({ width: 980, height: 552 })
      await page.goto(`/${alias}`)

      const content = page.locator('#slideshow .slidev-page-active .slidev-layout.default')
      await expect(content).toBeVisible()

      await expect(async () => {
        const metrics = await content.evaluate((el, side) => {
          const slide = el.closest('#slide-content')!.getBoundingClientRect()
          const image = side === 'left'
            ? el.previousElementSibling!
            : el.nextElementSibling!
          const imageRect = image.getBoundingClientRect()
          const contentRect = el.getBoundingClientRect()
          return {
            slideWidth: slide.width,
            slideEdge: slide[side],
            imageWidth: imageRect.width,
            imageEdge: imageRect[side],
            contentWidth: contentRect.width,
          }
        }, side)

        const value = Number.parseFloat(width)
        const expectedWidth = width.endsWith('%')
          ? metrics.slideWidth * value / 100
          : value

        expect(Math.abs(metrics.imageWidth - expectedWidth), 'image column width').toBeLessThanOrEqual(1)
        expect(Math.abs(metrics.imageEdge - metrics.slideEdge), 'outer edge of the image column').toBeLessThanOrEqual(1)
        expect(Math.abs(metrics.contentWidth - (metrics.slideWidth - metrics.imageWidth)), 'content column width').toBeLessThanOrEqual(1)
      }).toPass()
    })
  }
})
