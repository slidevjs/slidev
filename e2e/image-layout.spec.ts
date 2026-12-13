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

  const optionSlides = [
    {
      alias: 'image-left-options',
      side: 'left',
      expectedWidth: 980 * 0.3,
      expectedHeight: 240,
      expectedOpacity: '0.5',
      expectedRadius: '12px',
    },
    {
      alias: 'image-right-string-style',
      side: 'right',
      expectedWidth: 300,
      expectedHeight: 200,
      expectedOpacity: '0.6',
      expectedRadius: '16px',
    },
  ] as const

  for (const { alias, side, expectedWidth, expectedHeight, expectedOpacity, expectedRadius } of optionSlides) {
    test(`applies image object options on ${alias}`, async ({ page }) => {
      await page.setViewportSize({ width: 980, height: 552 })
      await page.goto(`/${alias}`)

      const content = page.locator('#slideshow .slidev-page-active .slidev-layout.default')
      await expect(content).toBeVisible()

      await expect(async () => {
        const metrics = await content.evaluate((el, side) => {
          const image = (side === 'left'
            ? el.previousElementSibling!
            : el.nextElementSibling!) as HTMLElement
          const imageRect = image.getBoundingClientRect()
          const computed = getComputedStyle(image)
          return {
            imageWidth: imageRect.width,
            imageHeight: imageRect.height,
            opacity: computed.opacity,
            borderRadius: computed.borderRadius,
            imageHasCustomClass: image.classList.contains('custom-image-box'),
            imageHasContentClass: image.classList.contains('custom-content-col'),
            contentHasCustomClass: el.classList.contains('custom-content-col'),
            contentHasImageClass: el.classList.contains('custom-image-box'),
          }
        }, side)

        expect(Math.abs(metrics.imageWidth - expectedWidth), 'image width').toBeLessThanOrEqual(1)
        expect(Math.abs(metrics.imageHeight - expectedHeight), 'image height').toBeLessThanOrEqual(1)
        expect(metrics.opacity).toBe(expectedOpacity)
        expect(metrics.borderRadius).toBe(expectedRadius)
        expect(metrics.imageHasCustomClass).toBe(true)
        expect(metrics.imageHasContentClass).toBe(false)
        expect(metrics.contentHasCustomClass).toBe(true)
        expect(metrics.contentHasImageClass).toBe(false)
      }).toPass()
    })
  }

  test('applies image object options on the image layout', async ({ page }) => {
    await page.setViewportSize({ width: 980, height: 552 })
    await page.goto('/image-options')

    const layout = page.locator('#slideshow .slidev-page-active .slidev-layout.custom-image-root')
    await expect(layout).toBeVisible()

    await expect(async () => {
      const metrics = await layout.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        const computed = getComputedStyle(el)
        return {
          width: rect.width,
          height: rect.height,
          opacity: computed.opacity,
          borderRadius: computed.borderRadius,
        }
      })

      expect(Math.abs(metrics.width - 480)).toBeLessThanOrEqual(1)
      expect(Math.abs(metrics.height - 280)).toBeLessThanOrEqual(1)
      expect(metrics.opacity).toBe('0.75')
      expect(metrics.borderRadius).toBe('10px')
    }).toPass()
  })
})
