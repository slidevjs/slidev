import { expect, test } from '@playwright/test'

test.describe('Iframe layout', () => {
  // #2281: the iframe should lay out and rasterize at its real on-screen
  // size, so embedded canvas-based pages are not bitmap-upscaled and blurred
  test('rasterizes at the on-screen size when the slide is scaled up', async ({ page }) => {
    await page.setViewportSize({ width: 1960, height: 1104 }) // 2x the default 980x552 slide size
    await page.goto('/18')

    const iframe = page.locator('#slide-content iframe')
    await expect(iframe).toBeVisible()

    await expect(async () => {
      const { displayedWidth, layoutWidth } = await iframe.evaluate((el: HTMLIFrameElement) => ({
        displayedWidth: el.getBoundingClientRect().width,
        layoutWidth: el.offsetWidth,
      }))
      expect(Math.abs(displayedWidth - 1960)).toBeLessThanOrEqual(2)
      expect(Math.abs(layoutWidth - displayedWidth)).toBeLessThanOrEqual(2)
    }).toPass()
  })

  test('keeps the design-size layout when the slide is scaled down', async ({ page }) => {
    await page.setViewportSize({ width: 490, height: 276 }) // 0.5x the default 980x552 slide size
    await page.goto('/18')

    const iframe = page.locator('#slide-content iframe')
    await expect(iframe).toBeVisible()

    await expect(async () => {
      const { displayedWidth, layoutWidth } = await iframe.evaluate((el: HTMLIFrameElement) => ({
        displayedWidth: el.getBoundingClientRect().width,
        layoutWidth: el.offsetWidth,
      }))
      expect(Math.abs(displayedWidth - 490)).toBeLessThanOrEqual(2)
      expect(layoutWidth).toBe(980)
    }).toPass()
  })
})
