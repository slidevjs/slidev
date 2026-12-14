import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { goPage, waitForSlide, waitForSlideReady } from './helpers/nav'

async function rightArrow(page: Page, n = 1) {
  for (let i = 0; i < n; i++)
    await page.keyboard.press('ArrowRight')
}

async function expectJoinedText(locator: Locator, expected: string) {
  await expect.poll(async () => (await locator.allTextContents()).join('')).toBe(expected)
}

test.describe('Basic', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/1')
    await waitForSlideReady(page)
  })

  test('basic nav', async ({ page }) => {
    await expect(page).toHaveURL('/1')
    await expect(page.getByText('Global Footer')).toBeVisible()
    await expect(page.locator('#page-root > #slide-container > #slide-content')).toBeVisible()

    await rightArrow(page)
    await expect(page).toHaveURL('/2')
    await expect(page.getByText('Global Footer')).toHaveCount(0)

    const page2Paragraph = page.locator('#page-root > #slide-container > #slide-content > #slideshow .slidev-page-2 > div > p')
    await expect(page2Paragraph).toHaveCSS('border-color', 'rgb(0, 128, 0)')
    await expect(page2Paragraph).not.toHaveCSS('color', 'rgb(128, 0, 0)')

    await goPage(page, 5)

    await expect(page.locator('#page-root > #slide-container > #slide-content > #slideshow .slidev-page-5 .slidev-code'))
      .toHaveText('<div>{{$slidev.nav.currentPage}}</div>')
    await expect(page.locator('#page-root > #slide-container > #slide-content > #slideshow .slidev-page-5 > div > p'))
      .toHaveText('Current Page: 5')
  })

  test('should nav correctly', async ({ page }) => {
    await goPage(page, 5)

    await page.keyboard.press('ArrowDown')
    await expect(page).toHaveURL('/6')
    await waitForSlide(page, 6)

    await rightArrow(page)
    await expect(page).toHaveURL('/6?clicks=1')

    await rightArrow(page, 6)
    await expect(page).toHaveURL('/7')

    await page.keyboard.press('ArrowLeft')
    await expect(page).toHaveURL('/6?clicks=6')

    await page.keyboard.press('ArrowDown')
    await expect(page).toHaveURL('/7')

    await page.keyboard.press('ArrowUp')
    await expect(page).toHaveURL('/6')
  })

  test('named slots', async ({ page }) => {
    await goPage(page, 8)
    await expect(page.locator('.col-right')).toContainText('Right')
  })

  test('clicks map', async ({ page }) => {
    await goPage(page, 9)
    await expect(page).toHaveURL('/9')

    const page9Visible = page.locator('#slideshow .slidev-page-9 .cy-content .slidev-vclick-target:not(.slidev-vclick-hidden)')

    await rightArrow(page)
    await expect(page).toHaveURL('/9?clicks=1')
    await expectJoinedText(page9Visible, 'CD')

    await rightArrow(page, 2)
    await expectJoinedText(page9Visible, 'ABCD')

    // v-click.hide
    await rightArrow(page)
    await expectJoinedText(page9Visible, 'ABC')
    await expect(page).toHaveURL('/9?clicks=4')

    await rightArrow(page)
    await expect(page).toHaveURL('/10')

    const page10Visible = page.locator('#slideshow .slidev-page-10 .cy-content-hide .slidev-vclick-target:not(.slidev-vclick-hidden)')

    await rightArrow(page)
    await expect(page).toHaveURL('/10?clicks=1')
    await expectJoinedText(page10Visible, 'BD')

    await rightArrow(page)
    await expectJoinedText(page10Visible, 'D')

    await rightArrow(page)
    await expectJoinedText(page10Visible, 'CD')

    await rightArrow(page)
    await expect(page).toHaveURL('/10?clicks=4')

    await rightArrow(page)
    await expect(page).toHaveURL('/11')
  })

  test('overview nav', async ({ page }) => {
    await goPage(page, 2)

    await page.keyboard.press('o')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/4')

    await page.keyboard.press('o')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/1')

    await page.keyboard.press('o')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page).not.toHaveURL('/1')

    await page.keyboard.press('o')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/1')
  })

  test('deep nested lists', async ({ page }) => {
    await goPage(page, 11)
    await expect(page).toHaveURL('/11')

    const depth3Visible = page.locator(
      '#slideshow .slidev-page-11 .cy-depth .slidev-vclick-target:not(.slidev-vclick-hidden) .slidev-vclick-target:not(.slidev-vclick-hidden) .slidev-vclick-target:not(.slidev-vclick-hidden)',
    )

    await rightArrow(page, 3)
    await expectJoinedText(depth3Visible, 'C')

    await rightArrow(page, 3)
    await expectJoinedText(depth3Visible, 'CD')

    await rightArrow(page, 3)
    await expectJoinedText(depth3Visible, 'CDGH')

    await rightArrow(page, 3)
    const topVisible = page.locator('#slideshow .slidev-page-11 .cy-depth > ul > .slidev-vclick-target:not(.slidev-vclick-hidden)')
    await expect.poll(async () => (await topVisible.allTextContents()).join('').replace(/\s+/g, ' ').trim()).toBe('A B CDEF GHIJKL')
  })

  test('slot in v-clicks', async ({ page }) => {
    await goPage(page, 12)
    await expect(page).toHaveURL('/12')

    await rightArrow(page, 6)
    await expect(page).toHaveURL('/12?clicks=6') // we should still be on page 12

    await rightArrow(page)
    await expect(page).toHaveURL('/13')
    await waitForSlide(page, 13)

    await expectJoinedText(
      page.locator('#slideshow .slidev-page-13 .cy-wrapdecorate > ul > .slidev-vclick-target.slidev-vclick-hidden'),
      'AEFZ',
    )

    const page13Visible = page.locator('#slideshow .slidev-page-13 .cy-wrapdecorate > ul > .slidev-vclick-target:not(.slidev-vclick-hidden)')

    await rightArrow(page, 3)
    await expectJoinedText(page13Visible, 'AEF')

    await rightArrow(page)
    await expectJoinedText(page13Visible, 'AEFZ')
  })

  test('click animation presets', async ({ page }) => {
    await goPage(page, 14)

    const targets = page.locator('#slideshow .slidev-page-14 .cy-animation-presets .slidev-vclick-target')
    await expect(targets.nth(0)).toHaveClass(/slidev-vclick-anim-fade/)
    await expect(targets.nth(0)).toHaveClass(/slidev-vclick-anim-up/)
    await expect(targets.nth(1)).toHaveClass(/slidev-vclick-anim-scale/)
    await expect(targets.nth(2)).toHaveClass(/slidev-vclick-anim-none/)

    const visible = page.locator('#slideshow .slidev-page-14 .cy-animation-presets .slidev-vclick-target:not(.slidev-vclick-hidden)')

    await rightArrow(page)
    await expect(visible).toHaveText('fade-up')

    await rightArrow(page)
    await expect(visible).toHaveCount(2)

    await rightArrow(page)
    await expect(visible).toHaveCount(3)
  })

  test('click animation from frontmatter', async ({ page }) => {
    await goPage(page, 15)

    const target = page.locator('#slideshow .slidev-page-15 .cy-animation-frontmatter .slidev-vclick-target')
    await expect(target).toHaveClass(/slidev-vclick-anim-fade/)
    await expect(target).toHaveClass(/slidev-vclick-anim-down/)

    await rightArrow(page)
    await expect(page.locator('#slideshow .slidev-page-15 .cy-animation-frontmatter .slidev-vclick-target:not(.slidev-vclick-hidden)'))
      .toHaveText('from-frontmatter')
  })

  test('click animation hierarchy and override', async ({ page }) => {
    await goPage(page, 16)

    const targets = page.locator('#slideshow .slidev-page-16 .cy-animation-hierarchy .slidev-vclick-target')

    // custom frontmatter still gets reflected for elements without modifiers
    await expect(targets.nth(0)).toHaveClass(/slidev-vclick-anim-foo/)

    // element modifiers override slide frontmatter preset
    await expect(targets.nth(1)).not.toHaveClass(/slidev-vclick-anim-foo/)
    await expect(targets.nth(1)).toHaveClass(/slidev-vclick-anim-fade/)
    await expect(targets.nth(1)).toHaveClass(/slidev-vclick-anim-right/)

    // none modifier also overrides slide frontmatter preset
    await expect(targets.nth(2)).not.toHaveClass(/slidev-vclick-anim-foo/)
    await expect(targets.nth(2)).toHaveClass(/slidev-vclick-anim-none/)
    await expect(targets.nth(2)).toHaveCSS('transition', /^none/)

    // another valid modifier should also override invalid frontmatter
    await expect(targets.nth(3)).not.toHaveClass(/slidev-vclick-anim-foo/)
    await expect(targets.nth(3)).toHaveClass(/slidev-vclick-anim-scale/)

    // reveal sequence remains functional with mixed presets
    await rightArrow(page, 4)
    await expect(page.locator('#slideshow .slidev-page-16 .cy-animation-hierarchy .slidev-vclick-target:not(.slidev-vclick-hidden)'))
      .toHaveCount(4)
  })

  test('annotated code block in v-click', async ({ page }) => {
    await goPage(page, 17)

    const wrapper = page.locator('#slideshow .slidev-page-17 .cy-code-in-vclick .slidev-code-wrapper')
    await expect(wrapper).toHaveClass(/slidev-vclick-hidden/)

    await rightArrow(page)
    await expect(wrapper).not.toHaveClass(/slidev-vclick-hidden/)
  })

  test('v-click.mount', async ({ page }) => {
    await goPage(page, 19)

    const expectMounted = async (mounted: string[]) => {
      for (const name of ['b', 'c', 'd', 'e', 'f', 'g', 'h']) {
        await expect(page.locator(`#slideshow .slidev-page-19 .cy-mount-${name}`))
          .toHaveCount(mounted.includes(name)
            ? 1
            : 0)
      }
    }

    await expectMounted(['e'])

    await rightArrow(page)
    await expectMounted(['e'])

    await rightArrow(page)
    await expectMounted(['b', 'c', 'e'])
    // mounted hidden, then shown with the same classes as `v-click`
    const mountB = page.locator('#slideshow .slidev-page-19 .cy-mount-b')
    await expect(mountB).toHaveClass(/slidev-vclick-target/)
    await expect(mountB).not.toHaveClass(/slidev-vclick-hidden/)
    await expect(mountB).toHaveCSS('opacity', '1')

    await rightArrow(page)
    await expectMounted(['b', 'c', 'd'])

    await rightArrow(page)
    await expect(page).toHaveURL('/19?clicks=4')
    await expectMounted(['b', 'c', 'd', 'f', 'g', 'h'])
    const mountF = page.locator('#slideshow .slidev-page-19 .cy-mount-f')
    await expect(mountF).toHaveClass(/slidev-vclick-anim-up/)
    await expect(mountF).not.toHaveClass(/slidev-vclick-hidden/)

    await rightArrow(page)
    await expect(page).toHaveURL('/19?clicks=5')
    await expectMounted(['b', 'c', 'f', 'g', 'h'])
  })

  test('marks only the currently visible slide with slidev-page-active', async ({ page }) => {
    await expect(page).toHaveURL('/1')

    // Initial state on slide 1 with preloaded slide 2 mounted in the DOM
    await expect(page.locator('#slideshow .slidev-page-active')).toHaveCount(1)
    const page1 = page.locator('#slideshow .slidev-page-1')
    const page2 = page.locator('#slideshow .slidev-page-2')

    await expect(page1).toHaveClass(/slidev-page/)
    await expect(page1).toHaveClass(/slidev-page-active/)
    await expect(page1).toBeVisible()

    await expect(page2).toBeAttached()
    await expect(page2).toBeHidden()
    await expect(page2).toHaveClass(/slidev-page/)
    await expect(page2).not.toHaveClass(/slidev-page-active/)

    // Forward navigation transfers the active class to slide 2
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL('/2')
    await expect(page.locator('#slideshow .slidev-page-active')).toHaveCount(1)
    await expect(page2).toHaveClass(/slidev-page/)
    await expect(page2).toHaveClass(/slidev-page-active/)
    await expect(page2).toBeVisible()
    await expect(page1).toBeAttached()
    await expect(page1).toBeHidden()
    await expect(page1).not.toHaveClass(/slidev-page-active/)

    // Backward navigation restores the active class to slide 1
    await page.keyboard.press('ArrowLeft')
    await expect(page).toHaveURL('/1')
    await expect(page.locator('#slideshow .slidev-page-active')).toHaveCount(1)
    await expect(page1).toHaveClass(/slidev-page-active/)
    await expect(page2).not.toHaveClass(/slidev-page-active/)

    // v-click progression keeps the active class on the current slide
    await goPage(page, 9)
    const page9 = page.locator('#slideshow .slidev-page-9')
    await expect(page.locator('#slideshow .slidev-page-active')).toHaveCount(1)
    await expect(page9).toHaveClass(/slidev-page/)
    await expect(page9).toHaveClass(/slidev-page-active/)

    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL('/9?clicks=1')
    await expect(page.locator('#slideshow .slidev-page-active')).toHaveCount(1)
    await expect(page9).toHaveClass(/slidev-page-active/)
  })

  test('marks the main slide active in presenter mode without marking Next preview', async ({ page }) => {
    await page.goto('/presenter/9')
    await expect(page).toHaveURL('/presenter/9')

    await expect(page.locator('.grid-section.main #slideshow .slidev-page-active')).toHaveCount(1)
    const mainPage9 = page.locator('.grid-section.main #slideshow .slidev-page-9')
    await expect(mainPage9).toHaveClass(/slidev-page/)
    await expect(mainPage9).toHaveClass(/slidev-page-active/)

    // Slide 9 has unrevealed clicks, so Next preview renders slide 9 as well
    const nextPage9 = page.locator('.grid-section.next .slidev-page-9')
    await expect(nextPage9).toBeAttached()
    await expect(nextPage9).toHaveClass(/slidev-page/)
    await expect(nextPage9).not.toHaveClass(/slidev-page-active/)
    await expect(page.locator('.grid-section.next .slidev-page-active')).toHaveCount(0)
  })

  test('v-switch open-ended range', async ({ page }) => {
    const visibleTargets = page.locator('#slideshow .slidev-page-31 .cy-vswitch-open-ended .slidev-vclick-target:not(.slidev-vclick-hidden):not(.slidev-vclick-display-none)')

    await goPage(page, 31)
    await expect(page.locator('#slideshow .slidev-page-31 .cy-vswitch-total')).toHaveText('4')
    await expectJoinedText(visibleTargets, 'Initial')

    const steps: [string, string][] = [
      ['/31?clicks=1', 'Intermediate'],
      ['/31?clicks=2', 'Final'],
      ['/31?clicks=3', 'FinalAfter 1'],
      ['/31?clicks=4', 'FinalAfter 1After 2'],
    ]

    for (const [url, text] of steps) {
      await rightArrow(page)
      await expect(page).toHaveURL(url)
      await expectJoinedText(visibleTargets, text)
    }

    // Advances to the next slide without extra clicks
    await rightArrow(page)
    await expect(page).toHaveURL('/32')

    // Backward navigation restores exact state at each step
    for (const [url, text] of [...steps].reverse().concat([
      ['/31', 'Initial'],
    ])) {
      await page.keyboard.press('ArrowLeft')
      await expect(page).toHaveURL(url)
      await expectJoinedText(visibleTargets, text)
    }
  })

  test('v-click display-none collapses layout while preserving DOM state', async ({ page }) => {
    await page.goto('/v-click-display-none')
    await waitForSlideReady(page)

    const slide = page.locator('#slideshow .slidev-page-33')
    const before = slide.locator('.cy-dn-before')
    const target = slide.locator('.cy-dn-target')
    const input = slide.locator('.cy-dn-input')
    const after = slide.locator('.cy-dn-after')
    const compBefore = slide.locator('.cy-dnc-before')
    const compTarget = slide.locator('.cy-dnc-target')
    const compAfter = slide.locator('.cy-dnc-after')
    const ctrlBefore = slide.locator('.cy-ctrl-before')
    const ctrlTarget = slide.locator('.cy-ctrl-target')
    const ctrlAfter = slide.locator('.cy-ctrl-after')

    const gapBetween = async (a: typeof before, b: typeof after) => {
      const aTop = await a.evaluate(el => el.getBoundingClientRect().top)
      const bTop = await b.evaluate(el => el.getBoundingClientRect().top)
      return Math.round(bTop - aTop)
    }

    // Hidden initially: collapsed with display: none, yet still mounted in the DOM
    await expect(target).toBeAttached()
    await expect(target).toHaveClass(/slidev-vclick-display-none/)
    await expect(target).toHaveCSS('display', 'none')
    await expect(compTarget).toHaveCSS('display', 'none')
    await expect(ctrlTarget).toHaveCSS('opacity', '0')
    await expect(ctrlTarget).not.toHaveCSS('display', 'none')

    const collapsedGap = await gapBetween(before, after)
    const collapsedCompGap = await gapBetween(compBefore, compAfter)
    const initialCtrlGap = await gapBetween(ctrlBefore, ctrlAfter)

    // Click 1 reveals directive target and expands vertical space
    await rightArrow(page)
    await expect(target).not.toHaveClass(/slidev-vclick-display-none/)
    await expect(target).toHaveCSS('opacity', '1')
    expect(await gapBetween(before, after)).toBeGreaterThan(collapsedGap)

    // Edit input inside target to prove component/DOM state survives hide + reveal
    await input.fill('preserved')
    await input.blur()

    // Click 2 reveals <v-click display-none> component target
    await rightArrow(page)
    await expect(compTarget).not.toHaveClass(/slidev-vclick-display-none/)
    await expect(compTarget).toHaveCSS('opacity', '1')
    expect(await gapBetween(compBefore, compAfter)).toBeGreaterThan(collapsedCompGap)

    // Click 3 reveals plain v-click control without changing its gap
    await rightArrow(page)
    await expect(ctrlTarget).toHaveCSS('opacity', '1')
    expect(await gapBetween(ctrlBefore, ctrlAfter)).toBe(initialCtrlGap)

    // Go back to click 0: targets collapse back to display: none and gaps shrink back
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(target).toHaveClass(/slidev-vclick-display-none/)
    await expect(target).toHaveCSS('display', 'none')
    await expect(compTarget).toHaveCSS('display', 'none')
    expect(await gapBetween(before, after)).toBe(collapsedGap)
    expect(await gapBetween(compBefore, compAfter)).toBe(collapsedCompGap)

    // Go forward again: input value is still preserved
    await rightArrow(page)
    await expect(target).toHaveCSS('opacity', '1')
    await expect(input).toHaveValue('preserved')
  })

  test('exposes data-slidev-clicks across play, presenter, overview, and print modes', async ({ page }) => {
    // Play mode: updates reactively on clicks forward and backward
    await goPage(page, 9)
    const page9 = page.locator('#slideshow .slidev-page-9')
    await expect(page9).toHaveAttribute('data-slidev-clicks', '0')
    await expect(page9).toHaveAttribute('data-slidev-clicks-total', '4')

    await rightArrow(page)
    await expect(page9).toHaveAttribute('data-slidev-clicks', '1')

    await rightArrow(page)
    await expect(page.locator('#slideshow .slidev-page-9[data-slidev-clicks="2"]')).toHaveCount(1)

    await rightArrow(page, 2)
    await expect(page9).toHaveAttribute('data-slidev-clicks', '4')

    await page.keyboard.press('ArrowLeft')
    await expect(page9).toHaveAttribute('data-slidev-clicks', '3')

    await page.keyboard.press('ArrowLeft')
    await expect(page9).toHaveAttribute('data-slidev-clicks', '2')

    // Presenter mode: main slide and Next preview expose their respective click counts
    await page.goto('/presenter/9')
    const mainPage9 = page.locator('.grid-section.main #slideshow .slidev-page-9')
    const nextPage9 = page.locator('.grid-section.next .slidev-page-9')
    await expect(mainPage9).toHaveAttribute('data-slidev-clicks', '0')
    await expect(nextPage9).toHaveAttribute('data-slidev-clicks', '1')

    await rightArrow(page)
    await expect(mainPage9).toHaveAttribute('data-slidev-clicks', '1')
    await expect(nextPage9).toHaveAttribute('data-slidev-clicks', '2')

    // Overview mode: CLICKS_MAX clamps to the slide's total clicks
    await page.goto('/overview')
    const overviewPage9 = page.locator('#slide-9 .slidev-page-9')
    await expect(overviewPage9).toHaveAttribute('data-slidev-clicks', '4')
    await expect(overviewPage9).toHaveAttribute('data-slidev-clicks-total', '4')

    // Print/Export with clicks: each rendered step carries its click count
    await page.goto('/export?print=clicks&range=9')
    const printPages9 = page.locator('#export-content .print-slide-container .slidev-page-9')
    await expect(printPages9).toHaveCount(5)
    for (let i = 0; i <= 4; i++)
      await expect(printPages9.nth(i)).toHaveAttribute('data-slidev-clicks', String(i))
  })
})
