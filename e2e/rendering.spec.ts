import { expect, test } from '@playwright/test'
import { waitForSlideReady } from './helpers/nav'

test.describe('Content rendering', () => {
  test('renders inline and display KaTeX math expressions', async ({ page }) => {
    // Inline KaTeX on Page 3 ($x+2$)
    await page.goto('/3')
    await waitForSlideReady(page)
    await expect(page.locator('#slideshow .slidev-page-3 .katex')).toBeVisible()

    // Display KaTeX block on Page 7
    await page.goto('/7')
    await waitForSlideReady(page)
    await expect(page.locator('#slideshow .slidev-page-7 .katex-display .katex')).toBeVisible()
  })

  test('renders Shiki syntax-highlighted code blocks', async ({ page }) => {
    await page.goto('/17?clicks=1')
    await waitForSlideReady(page)

    const code = page.locator('#slideshow .slidev-page-17 pre.shiki code')
    await expect(code).toBeVisible()
    await expect(code).toContainText('const answer = 42')
    expect(await code.locator('span').count()).toBeGreaterThan(1)
  })

  test('renders Mermaid diagram as SVG', async ({ page }) => {
    await page.goto('/20')
    await waitForSlideReady(page)

    const diagram = page.locator('#slideshow .slidev-page-20 .mermaid svg')
    await expect(diagram).toBeVisible()
    await expect(diagram).toContainText('Start')
    await expect(diagram).toContainText('End')
  })
})
