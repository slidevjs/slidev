import { expect, test } from '@playwright/test'
import { waitForSlideReady } from './helpers/nav'

test.describe('Overview and secondary routes', () => {
  test('opens and dismisses QuickOverview and jumps by clicking a slide card', async ({ page }) => {
    await page.goto('/1')
    await waitForSlideReady(page)

    const closeButton = page.getByTitle('Close')

    // Open with `o` and dismiss with Escape without navigating
    await page.keyboard.press('o')
    await expect(closeButton).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(closeButton).toBeHidden()
    await expect(page).toHaveURL('/1')

    // Open with backtick and click slide 5 preview card to jump directly
    await page.keyboard.press('`')
    await expect(closeButton).toBeVisible()

    await page.locator('div.inline-block', {
      has: page.locator('.slidev-page-5'),
    }).click()
    await expect(page).toHaveURL('/5')
    await expect(closeButton).toBeHidden()
  })

  test('renders QuickOverview slides only when they get close to the visible area', async ({ page }) => {
    await page.goto('/1')
    await waitForSlideReady(page)
    await page.keyboard.press('o')

    const overview = page.locator('.quick-overview-container')
    const lastCard = overview.locator('.grid > div').last()
    await expect(overview.locator('.slidev-page-1')).toBeVisible()
    await expect(lastCard).toBeAttached()
    await expect(lastCard.locator('.slidev-page')).toHaveCount(0)

    const height = await overview.evaluate(el => el.scrollHeight)
    await lastCard.scrollIntoViewIfNeeded()
    await expect(lastCard.locator('.slidev-page')).toBeVisible()
    expect(await overview.evaluate(el => el.scrollHeight)).toBe(height)

    // Slides stay rendered after scrolling away
    await overview.evaluate((el) => {
      el.scrollTop = 0
    })
    await expect(lastCard).not.toBeInViewport()
    await expect(lastCard.locator('.slidev-page')).toHaveCount(1)
  })

  test('does not re-render the whole /overview page for each slide that finishes loading', async ({ page }) => {
    // Vue reports component updates to the devtools hook in dev mode. Slot content is reported
    // for its owner as well, so count the trees that the page component has rendered.
    await page.addInitScript(() => {
      const trees = new Set<unknown>()
      Object.assign(window, {
        __overviewTrees: trees,
        __VUE_DEVTOOLS_GLOBAL_HOOK__: {
          emit(event: string, _app: unknown, _uid: number, _parentUid: number, instance?: { type: { __file?: string }, subTree: unknown }) {
            if (event === 'component:updated' && instance?.type.__file?.endsWith('/pages/overview.vue'))
              trees.add(instance.subTree)
          },
        },
      })
    })
    await page.goto('/overview')

    const blocks = page.locator('.overview-slide-block')
    await expect(blocks.first()).toBeVisible()
    await expect(page.locator('[data-slidev-clicks-total]')).toHaveCount(await blocks.count())

    const renders = await page.evaluate(() => (window as any).__overviewTrees.size as number)
    expect(renders).toBeGreaterThan(0)
    expect(renders).toBeLessThan(5)
  })

  test('renders dedicated /overview page with slides and notes', async ({ page }) => {
    await page.goto('/overview')

    await expect(page.locator('.overview-slide-block').first()).toBeVisible()
    expect(await page.locator('.overview-slide-block').count()).toBeGreaterThanOrEqual(20)
    await expect(page.locator('.slidev-page-1')).toBeVisible()
    await expect(page.getByText('Speaker notes for Page 1')).toBeVisible()
  })

  test('plays clicks and opens slides from the cards on /overview', async ({ page, context }) => {
    await page.goto('/overview')

    const card = page.locator('#slide-15 .overview-slide-card')
    const clickText = card.getByText('from-frontmatter')
    await expect(clickText).not.toHaveClass(/slidev-vclick-hidden/)

    // The clicks of this slide come from `v-click`, they are only known once it is mounted
    const slider = card.getByTitle('Clicks in this slide: 2')
    await slider.getByText('0', { exact: true }).click()
    await expect(clickText).toHaveClass(/slidev-vclick-hidden/)
    await expect(slider).toContainText('0/1')
    await slider.getByText('1', { exact: true }).last().click()
    await expect(clickText).not.toHaveClass(/slidev-vclick-hidden/)
    await expect(page.locator('#slide-1').getByTitle(/^Clicks in this slide/)).toHaveCount(0)

    const newTab = context.waitForEvent('page')
    await card.locator('> .bg-main').dblclick()
    await expect(await newTab).toHaveURL('/15')
  })

  test('preserves and restores /overview scroll position via URL hash', async ({ page }) => {
    await page.goto('/overview')
    await expect(page.locator('.overview-slide-block').first()).toBeVisible()

    const navButton = (n: number) => page.locator('nav button', {
      hasText: new RegExp(`^${n}$`),
    })

    // Clicking a slide number updates the hash and scrolls the block into view
    await navButton(10).click()
    await expect(page).toHaveURL(/\/overview#slide-10$/)
    await expect(page.locator('#slide-10')).toBeInViewport()

    // Reloading preserves scroll position at the hashed slide
    await page.reload()
    await expect(page.locator('#slide-10')).toBeInViewport()

    // Clicking the already-active slide after scrolling away scrolls back to it
    await page.locator('main').evaluate((el) => {
      el.scrollTop = 0
    })
    await expect(page.locator('#slide-10')).not.toBeInViewport()
    await navButton(10).click()
    await expect(page.locator('#slide-10')).toBeInViewport()

    // Rapid clicks settle on the final clicked slide without scrolling back
    await navButton(2).click()
    await navButton(15).click()
    await expect(page).toHaveURL(/\/overview#slide-15$/)
    await expect(page.locator('#slide-15')).toBeInViewport()

    // Out-of-range hash on fresh load is safely ignored
    await page.goto('/overview#slide-999')
    await page.reload()
    await expect(page.locator('#slide-1')).toBeInViewport()
  })

  test('renders /entry page with working links to core views', async ({ page }) => {
    await page.goto('/entry')

    await expect(page.getByRole('link', { name: 'Slides' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Presenter' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Clicker' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Notes' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Overview' })).toBeVisible()

    await page.getByRole('link', { name: 'Slides' }).click()
    await expect(page).toHaveURL('/1')
    await waitForSlideReady(page)
  })

  test('renders /export page with all slides in print layout', async ({ page }) => {
    await page.goto('/export')

    await expect(page.getByText('Export as Vector File')).toBeVisible()
    await expect(page.locator('#export-content .print-slide-container').first()).toBeVisible()
    expect(await page.locator('#export-content .print-slide-container').count()).toBeGreaterThanOrEqual(20)
  })
})
