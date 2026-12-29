import type { ChildProcess } from 'node:child_process'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { expect, test } from '@playwright/test'
import { revealNavControls, waitForSlide, waitForSlideReady } from './helpers/nav'

function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, 'localhost', () => {
      const address = server.address()
      const port = typeof address === 'object' && address
        ? address.port
        : 0
      server.close(() => resolvePort(port))
    })
  })
}

async function waitForServer(url: string, logs: string[], timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok)
        return
    }
    catch {}
    await new Promise(r => setTimeout(r, 300))
  }
  throw new Error(`Timed out waiting for Slidev server at ${url}\nLogs:\n${logs.join('')}`)
}

test.describe('Linear deck keeps standard UI without 2D grid controls', () => {
  test('omits 4-way buttons, 2D QuickOverview columns, and indented /overview rows', async ({ page }) => {
    await page.goto('/1')
    await waitForSlideReady(page)

    const nav = await revealNavControls(page)
    await expect(nav.getByTitle('Go to previous slide')).toBeVisible()
    await expect(nav.getByTitle('Go to next slide')).toBeVisible()
    await expect(nav.getByTitle('Previous column')).toHaveCount(0)
    await expect(nav.getByTitle('Next column')).toHaveCount(0)
    await expect(nav.getByTitle('Previous nested slide')).toHaveCount(0)
    await expect(nav.getByTitle('Next nested slide')).toHaveCount(0)
    await expect(nav.getByTitle('Grid position (column.row)')).toHaveCount(0)

    await page.keyboard.press('o')
    await expect(page.getByTitle('Close')).toBeVisible()
    await expect(page.locator('.overview-grid-column')).toHaveCount(0)
    await page.keyboard.press('Escape')

    await page.goto('/overview')
    await expect(page.locator('.overview-slide-block').first()).toBeVisible()
    await expect(page.locator('.overview-slide-block[data-nested="true"]')).toHaveCount(0)
  })
})

test.describe('2D grid slide navigation and overview', () => {
  let tempDir: string
  let serverProc: ChildProcess | undefined
  let baseUrl: string

  test.beforeAll(async () => {
    test.setTimeout(120_000)
    tempDir = mkdtempSync(join(tmpdir(), 'slidev-grid-e2e-'))

    writeFileSync(join(tempDir, 'topic2-detail.md'), `# Detail 2A
`)

    writeFileSync(join(tempDir, 'slides.md'), `---
theme: none
title: Grid Deck
---

# Topic 1

<div v-click>Hidden detail</div>

<!--
Notes for Topic 1
-->

---
nested: true
---

# Detail 1A

<!--
Notes for Detail 1A
-->

---
nested: true
layout: center
skipInNavigation: true
---

# Detail 1B

---

# Topic 2

<!--
Notes for Topic 2
-->

---
src: ./topic2-detail.md
nested: true
---

---

# Topic 3
`)

    const port = await getFreePort()
    baseUrl = `http://localhost:${port}`
    const slidevBin = resolve(import.meta.dirname, '../packages/slidev/bin/slidev.mjs')
    const logs: string[] = []

    serverProc = spawn(process.execPath, [
      slidevBin,
      'slides.md',
      '--port',
      String(port),
      '--log',
      'warn',
    ], {
      cwd: tempDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    serverProc.stdout?.on('data', d => logs.push(d.toString()))
    serverProc.stderr?.on('data', d => logs.push(d.toString()))

    await waitForServer(`${baseUrl}/`, logs)
  })

  test.afterAll(async () => {
    if (serverProc && serverProc.exitCode === null) {
      await new Promise<void>((resolveExit) => {
        serverProc!.once('exit', () => resolveExit())
        serverProc!.kill()
        setTimeout(resolveExit, 3_000)
      })
    }
    if (tempDir) {
      rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 200,
      })
    }
  })

  test('navigates 2D columns/rows with arrow keys and linearly through clicks with Space', async ({ page }) => {
    await page.goto(`${baseUrl}/1`)
    await waitForSlide(page, 1)

    const coord = page.locator('nav').getByTitle('Grid position (column.row)')
    await expect(coord).toHaveText('1.1')

    // Space advances v-click on slide 1, then moves linearly to slide 2 (1.2)
    await page.keyboard.press('Space')
    await expect(page).toHaveURL(/\/1\?clicks=1$/)
    await page.keyboard.press('Space')
    await expect(page).toHaveURL(/\/2$/)
    await expect(coord).toHaveText('1.2')

    // ArrowDown moves down the column to slide 3 (1.3), and stops at bottom boundary
    await page.keyboard.press('ArrowDown')
    await expect(page).toHaveURL(/\/3$/)
    await expect(coord).toHaveText('1.3')
    await page.keyboard.press('ArrowDown')
    await expect(page).toHaveURL(/\/3$/)

    // ArrowUp moves back up the column to slide 2 (1.2)
    await page.keyboard.press('ArrowUp')
    await expect(page).toHaveURL(/\/2$/)
    await expect(coord).toHaveText('1.2')

    // ArrowRight jumps to top of column 2 -> slide 4 (2.1)
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(/\/4$/)
    await expect(coord).toHaveText('2.1')

    // ArrowDown moves to slide 5 (2.2), ArrowRight moves to slide 6 (3.1)
    await page.keyboard.press('ArrowDown')
    await expect(page).toHaveURL(/\/5$/)
    await expect(coord).toHaveText('2.2')
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(/\/6$/)
    await expect(coord).toHaveText('3.1')

    // ArrowLeft moves back to top of column 2 -> slide 4 (2.1)
    await page.keyboard.press('ArrowLeft')
    await expect(page).toHaveURL(/\/4$/)
    await expect(coord).toHaveText('2.1')
  })

  test('previews and skips an optional row in both directions on the clicker', async ({ page, context }) => {
    await page.goto(`${baseUrl}/2`)
    await waitForSlide(page, 2)
    const presenter = await context.newPage()
    await presenter.goto(`${baseUrl}/presenter/2`)
    await expect(presenter.locator('.grid-section.next')).toContainText('Topic 2')

    const clicker = await context.newPage()
    await clicker.goto(`${baseUrl}/clicker`)
    await clicker.getByRole('button', { name: /Up next: Topic 2/ }).click()
    await expect(page).toHaveURL(`${baseUrl}/4`)
    await expect(presenter).toHaveURL(`${baseUrl}/presenter/4`)
    await clicker.getByRole('button', { name: 'Previous' }).click()
    await expect(page).toHaveURL(`${baseUrl}/2`)
    await expect(presenter).toHaveURL(`${baseUrl}/presenter/2`)
  })

  test('renders 4-way NavControls buttons with proper boundary disabled states', async ({ page }) => {
    await page.goto(`${baseUrl}/1`)
    await waitForSlide(page, 1)

    const nav = await revealNavControls(page)
    const leftBtn = nav.getByTitle('Previous column')
    const rightBtn = nav.getByTitle('Next column')
    const upBtn = nav.getByTitle('Previous nested slide')
    const downBtn = nav.getByTitle('Next nested slide')
    const coord = nav.getByTitle('Grid position (column.row)')

    // Slide 1 (1.1): left and up disabled; right and down enabled
    await expect(leftBtn).toHaveClass(/\bdisabled\b/)
    await expect(upBtn).toHaveClass(/\bdisabled\b/)
    await expect(rightBtn).not.toHaveClass(/\bdisabled\b/)
    await expect(downBtn).not.toHaveClass(/\bdisabled\b/)
    await expect(coord).toHaveText('1.1')

    // Click Down -> slide 2 (1.2): up and down both enabled
    await downBtn.click()
    await expect(page).toHaveURL(/\/2$/)
    await expect(coord).toHaveText('1.2')
    await expect(upBtn).not.toHaveClass(/\bdisabled\b/)
    await expect(downBtn).not.toHaveClass(/\bdisabled\b/)

    // Click Right -> slide 4 (2.1): left, right, down enabled; up disabled
    await rightBtn.click()
    await expect(page).toHaveURL(/\/4$/)
    await expect(coord).toHaveText('2.1')
    await expect(leftBtn).not.toHaveClass(/\bdisabled\b/)
    await expect(rightBtn).not.toHaveClass(/\bdisabled\b/)
    await expect(upBtn).toHaveClass(/\bdisabled\b/)
    await expect(downBtn).not.toHaveClass(/\bdisabled\b/)

    // Click Down -> slide 5 (2.2): down disabled (bottom of col 2)
    await downBtn.click()
    await expect(page).toHaveURL(/\/5$/)
    await expect(coord).toHaveText('2.2')
    await expect(upBtn).not.toHaveClass(/\bdisabled\b/)
    await expect(downBtn).toHaveClass(/\bdisabled\b/)

    // Click Right -> slide 6 (3.1): right, up, down disabled; left enabled
    await rightBtn.click()
    await expect(page).toHaveURL(/\/6$/)
    await expect(coord).toHaveText('3.1')
    await expect(leftBtn).not.toHaveClass(/\bdisabled\b/)
    await expect(rightBtn).toHaveClass(/\bdisabled\b/)
    await expect(upBtn).toHaveClass(/\bdisabled\b/)
    await expect(downBtn).toHaveClass(/\bdisabled\b/)

    // Click Left -> slide 4 (2.1)
    await leftBtn.click()
    await expect(page).toHaveURL(/\/4$/)
    await expect(coord).toHaveText('2.1')
  })

  test('renders 2D Reveal.js-style grid in QuickOverview and navigates with arrow keys', async ({ page }) => {
    await page.goto(`${baseUrl}/1`)
    await waitForSlide(page, 1)

    await page.keyboard.press('o')
    await expect(page.getByTitle('Close')).toBeVisible()

    // 3 columns rendered side by side with nested slides stacked vertically beneath their parent
    await expect(page.locator('.overview-grid-column')).toHaveCount(3)

    const col1Row1 = page.locator('[data-grid-col="1"][data-grid-row="1"]')
    const col1Row2 = page.locator('[data-grid-col="1"][data-grid-row="2"]')
    const col2Row1 = page.locator('[data-grid-col="2"][data-grid-row="1"]')

    // Nested slide 1.2 is directly below 1.1; column 2 slide 2.1 is to the right of 1.1 on the top row
    await expect.poll(async () => {
      const box11 = await col1Row1.boundingBox()
      const box12 = await col1Row2.boundingBox()
      const box21 = await col2Row1.boundingBox()
      if (!box11 || !box12 || !box21)
        return false
      return Math.abs(box12.x - box11.x) <= 2
        && box12.y > box11.y + box11.height
        && box21.x > box11.x + box11.width
        && Math.abs(box21.y - box11.y) <= 2
    }).toBe(true)

    // ArrowRight -> col 2 (slide 4), ArrowDown -> slide 5, Enter -> navigate to /5
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/5$/)
  })

  test('renders dedicated /overview page as an indented vertical list with sidebar hierarchy and hash nav', async ({ page }) => {
    await page.goto(`${baseUrl}/overview`)

    await expect(page.locator('.overview-slide-block')).toHaveCount(6)
    await expect(page.locator('.overview-slide-block[data-nested="true"]')).toHaveCount(3)

    // Nested slides (#2, #3, #5) are indented cleanly relative to top-level slides (#1, #4, #6)
    const slide1 = page.locator('#slide-1')
    const slide2 = page.locator('#slide-2')
    const slide4 = page.locator('#slide-4')
    const slide5 = page.locator('#slide-5')

    await expect(slide1).not.toHaveAttribute('data-nested', 'true')
    await expect(slide2).toHaveAttribute('data-nested', 'true')
    await expect(slide4).not.toHaveAttribute('data-nested', 'true')
    await expect(slide5).toHaveAttribute('data-nested', 'true')

    const pad1 = await slide1.evaluate(el => Number.parseFloat(getComputedStyle(el).paddingLeft))
    const pad2 = await slide2.evaluate(el => Number.parseFloat(getComputedStyle(el).paddingLeft))
    expect(pad2).toBeGreaterThan(pad1)

    // Flat vertical layout: slide 4 sits below slide 2 (not to the right) and speaker notes are visible
    const box1 = (await slide1.boundingBox())!
    const box2 = (await slide2.boundingBox())!
    const box4 = (await slide4.boundingBox())!
    expect(box2.y).toBeGreaterThan(box1.y)
    expect(box4.y).toBeGreaterThan(box2.y)
    await expect(page.getByText('Notes for Topic 1')).toBeVisible()
    await expect(page.getByText('Notes for Detail 1A')).toBeVisible()
    await expect(slide2).toContainText('1.2')
    await expect(slide4).toContainText('2.1')

    // Left sidebar indents nested slide buttons and preserves #slide-N hash navigation
    const railBtn1 = page.locator('nav button', { hasText: /^1$/ })
    const railBtn2 = page.locator('nav button', { hasText: /^2$/ })
    const railBtn5 = page.locator('nav button', { hasText: /^5$/ })
    const railBox1 = (await railBtn1.boundingBox())!
    const railBox2 = (await railBtn2.boundingBox())!
    expect(railBox2.x).toBeGreaterThan(railBox1.x)

    await railBtn5.click()
    await expect(page).toHaveURL(/\/overview#slide-5$/)
    await expect(slide5).toBeInViewport()
  })
})
