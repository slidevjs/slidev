import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { waitForSlideReady } from './helpers/nav'

function trackNavPosts(page: Page) {
  const counter = { count: 0 }
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().includes('/@server-reactive/nav'))
      counter.count++
  })
  return counter
}

test.describe('Presenter mode and live sync', () => {
  test('renders speaker notes and cycles presenter layouts', async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('slidev-presenter-layout', '1')
    })

    await page.goto('/presenter/1')
    await expect(page.locator('.grid-container')).toBeVisible()

    // Shows speaker notes for Slide 1
    await expect(page.locator('.grid-section.note')).toContainText('Speaker notes for Page 1')

    // Advancing updates notes to Slide 2
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL('/presenter/2')
    await expect(page.locator('.grid-section.note')).toContainText('Speaker notes for Page 2')

    // Cycles layouts 1 -> 2 -> 3 -> 1 via toolbar button
    const layoutButton = page.getByTitle('Toggle Presenter Layout')
    await expect(layoutButton).toContainText('1')

    await layoutButton.click()
    await expect(layoutButton).toContainText('2')
    await expect.poll(() => page.evaluate(() => localStorage.getItem('slidev-presenter-layout'))).toBe('2')

    await layoutButton.click()
    await expect(layoutButton).toContainText('3')
    await expect.poll(() => page.evaluate(() => localStorage.getItem('slidev-presenter-layout'))).toBe('3')

    await layoutButton.click()
    await expect(layoutButton).toContainText('1')
    await expect.poll(() => page.evaluate(() => localStorage.getItem('slidev-presenter-layout'))).toBe('1')
  })

  test('syncs navigation from Presenter to Play viewer and Notes viewer', async ({ context }) => {
    const playPage = await context.newPage()
    const presenterPage = await context.newPage()
    const notesPage = await context.newPage()

    await playPage.goto('/1')
    await waitForSlideReady(playPage)

    await presenterPage.goto('/presenter/1')
    await expect(presenterPage.locator('.grid-container')).toBeVisible()

    await notesPage.goto('/notes')
    await expect(notesPage.getByText('Speaker notes for Page 1')).toBeVisible()

    // Navigate forward in Presenter mode -> Play and Notes tabs follow automatically
    await presenterPage.keyboard.press('ArrowRight')
    await expect(presenterPage).toHaveURL('/presenter/2')
    await expect(playPage).toHaveURL(/\/2(\?clicks=0)?$/)
    await expect(notesPage.getByText('Speaker notes for Page 2')).toBeVisible()

    // Navigate forward from Play viewer -> Presenter and Notes tabs follow automatically
    await playPage.bringToFront()
    await playPage.keyboard.press('ArrowRight')
    await expect(playPage).toHaveURL('/3')
    await expect(presenterPage).toHaveURL(/\/presenter\/3(\?clicks=0)?$/)
    await expect(notesPage.getByText('No notes for Slide 3.')).toBeVisible()

    await playPage.close()
    await presenterPage.close()
    await notesPage.close()
  })

  test('syncs between multiple presenter views without follower echoes', async ({ context }) => {
    const presenterA = await context.newPage()
    const presenterB = await context.newPage()

    const postsA = trackNavPosts(presenterA)
    const postsB = trackNavPosts(presenterB)

    await presenterA.goto('/presenter/1')
    await expect(presenterA.locator('.grid-container')).toBeVisible()
    await presenterB.goto('/presenter')
    await expect(presenterB.locator('.grid-container')).toBeVisible()
    await expect(presenterB).toHaveURL('/presenter/1')

    // Wait past server-ref's 10ms debounce before counting movement echoes
    await presenterA.waitForTimeout(100)
    postsA.count = 0
    postsB.count = 0

    // Presenter A moves -> Presenter B follows without echoing a POST
    await presenterA.bringToFront()
    await presenterA.keyboard.press('ArrowRight')
    await expect(presenterA).toHaveURL('/presenter/2')
    await expect(presenterB).toHaveURL('/presenter/2')
    await presenterB.waitForTimeout(100)
    expect(postsA.count).toBeGreaterThan(0)
    expect(postsB.count).toBe(0)

    postsA.count = 0
    postsB.count = 0

    // Presenter B moves -> Presenter A follows without echoing a POST
    await presenterB.bringToFront()
    await presenterB.keyboard.press('ArrowRight')
    await expect(presenterB).toHaveURL('/presenter/3')
    await expect(presenterA).toHaveURL('/presenter/3')
    await presenterA.waitForTimeout(100)
    expect(postsB.count).toBeGreaterThan(0)
    expect(postsA.count).toBe(0)

    await presenterA.close()
    await presenterB.close()
  })

  test('joining via bare entry URL or reloading a stale URL keeps other windows in place', async ({ context }) => {
    const presenterA = await context.newPage()
    await presenterA.goto('/presenter/1')
    await expect(presenterA.locator('.grid-container')).toBeVisible()

    await presenterA.keyboard.press('ArrowRight')
    await expect(presenterA).toHaveURL('/presenter/2')
    await presenterA.keyboard.press('ArrowRight')
    await expect(presenterA).toHaveURL('/presenter/3')

    // Opening bare /presenter joins slide 3 without moving Presenter A
    const presenterB = await context.newPage()
    await presenterB.goto('/presenter')
    await expect(presenterB).toHaveURL('/presenter/3')
    await expect(presenterA).toHaveURL('/presenter/3')

    // Opening bare / joins slide 3 without moving Presenter A
    const playPage = await context.newPage()
    await playPage.goto('/')
    await waitForSlideReady(playPage)
    await expect(playPage).toHaveURL('/3')
    await expect(presenterA).toHaveURL('/presenter/3')

    // Reloading a tab from a stale URL (/1) rejoins slide 3 without pulling Presenter A back
    const reloadPosts = trackNavPosts(playPage)
    await playPage.evaluate(() => window.history.replaceState(null, '', '/1'))
    await playPage.reload()
    await waitForSlideReady(playPage)
    await expect(playPage).toHaveURL('/3')
    await expect(presenterA).toHaveURL('/presenter/3')
    await playPage.waitForTimeout(100)
    expect(reloadPosts.count).toBe(0)

    await playPage.close()
    await presenterB.close()
    await presenterA.close()
  })

  test('saves the note being edited with Ctrl+S or Cmd+S', async ({ page }) => {
    // Answer the save here, so the fixture's slides.md is not rewritten
    const saves: unknown[] = []
    await page.route('**/__slidev/slides/1.json', async (route) => {
      if (route.request().method() !== 'POST')
        return route.fallback()
      saves.push(route.request().postDataJSON())
      await route.fulfill({ contentType: 'application/json', body: 'null' })
    })

    await page.goto('/presenter/1')
    // The editor does not pick up a note that loads after it opens
    await expect(page.locator('.grid-section.note')).toContainText('Speaker notes for Page 1')

    await page.getByTitle('Edit Notes').click()
    const editor = page.locator('.grid-section.note textarea')
    await expect(editor).toBeFocused()

    // Records whether the browser's default action was stopped
    await page.evaluate(() => {
      const prevented: boolean[] = []
      Object.assign(window, { prevented })
      window.addEventListener('keydown', (e) => {
        if (e.key === 's')
          prevented.push(e.defaultPrevented)
      })
    })
    const prevented = () => page.evaluate(() => (window as any).prevented)

    await page.keyboard.press('Control+s')
    await expect.poll(prevented).toEqual([true])
    await expect.poll(() => saves).toEqual([
      { note: 'Speaker notes for Page 1' },
    ])

    await page.keyboard.press('Meta+s')
    await expect.poll(prevented).toEqual([true, true])
    await expect.poll(() => saves.length).toBe(2)

    await page.keyboard.press('End')
    await page.keyboard.press('s')
    await expect(editor).toHaveValue('Speaker notes for Page 1s')
    await expect.poll(prevented).toEqual([true, true, false])
    // Shorter than the half second of the automatic save
    await page.waitForTimeout(100)
    expect(saves.length).toBe(2)
  })
})
