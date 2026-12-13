import type { ChildProcess } from 'node:child_process'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { expect, test } from '@playwright/test'
import { waitForSlide } from './helpers/nav'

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

test.describe('2D grid slide navigation and overview', () => {
  let tempDir: string
  let serverProc: ChildProcess | undefined
  let baseUrl: string

  test.beforeAll(async () => {
    test.setTimeout(120_000)
    tempDir = mkdtempSync(join(tmpdir(), 'slidev-grid-e2e-'))

    writeFileSync(join(tempDir, 'slides.md'), `---
theme: none
title: Grid Deck
---

# Topic 1

<div v-click>Hidden detail</div>

<!--
Notes for Topic 1
-->

--- nested

# Detail 1A

--- nested
layout: center
---

# Detail 1B

---

# Topic 2

---
nested: true
---

# Detail 2A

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

    // Coordinates shown in NavControls: (1,1)
    await expect(page.locator('nav')).toContainText('(1,1)')

    // Space advances v-click on slide 1, then moves linearly to slide 2 (1,2)
    await page.keyboard.press('Space')
    await expect(page).toHaveURL(/\/1\?clicks=1$/)
    await page.keyboard.press('Space')
    await expect(page).toHaveURL(/\/2$/)
    await expect(page.locator('nav')).toContainText('(1,2)')

    // ArrowDown moves down the column to slide 3 (1,3), and stops at bottom boundary
    await page.keyboard.press('ArrowDown')
    await expect(page).toHaveURL(/\/3$/)
    await expect(page.locator('nav')).toContainText('(1,3)')
    await page.keyboard.press('ArrowDown')
    await expect(page).toHaveURL(/\/3$/)

    // ArrowRight jumps to top of column 2 -> slide 4 (2,1)
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(/\/4$/)
    await expect(page.locator('nav')).toContainText('(2,1)')

    // ArrowDown moves to slide 5 (2,2), ArrowRight moves to slide 6 (3,1)
    await page.keyboard.press('ArrowDown')
    await expect(page).toHaveURL(/\/5$/)
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(/\/6$/)
    await expect(page.locator('nav')).toContainText('(3,1)')

    // ArrowLeft moves back to top of column 2 -> slide 4 (2,1)
    await page.keyboard.press('ArrowLeft')
    await expect(page).toHaveURL(/\/4$/)
  })

  test('renders 2D grid in QuickOverview and navigates with arrow keys', async ({ page }) => {
    await page.goto(`${baseUrl}/1`)
    await waitForSlide(page, 1)

    await page.keyboard.press('o')
    await expect(page.getByTitle('Close')).toBeVisible()

    // Verify grid placement: slide 2 is col 1 row 2; slide 4 is col 2 row 1
    const card2 = page.locator('div.relative', {
      has: page.locator('.slidev-page-2'),
    })
    const card4 = page.locator('div.relative', {
      has: page.locator('.slidev-page-4'),
    })
    await expect(card2).toHaveCSS('grid-column-start', '1')
    await expect(card2).toHaveCSS('grid-row-start', '2')
    await expect(card4).toHaveCSS('grid-column-start', '2')
    await expect(card4).toHaveCSS('grid-row-start', '1')

    // ArrowRight -> col 2 (slide 4), ArrowDown -> slide 5, Enter -> navigate to /5
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/5$/)
  })

  test('renders dedicated /overview page as a 2D grid', async ({ page }) => {
    await page.goto(`${baseUrl}/overview`)

    await expect(page.locator('.overview-slide-block')).toHaveCount(6)
    await expect(page.locator('#slide-1')).toHaveCSS('grid-column-start', '1')
    await expect(page.locator('#slide-1')).toHaveCSS('grid-row-start', '1')
    await expect(page.locator('#slide-2')).toHaveCSS('grid-column-start', '1')
    await expect(page.locator('#slide-2')).toHaveCSS('grid-row-start', '2')
    await expect(page.locator('#slide-4')).toHaveCSS('grid-column-start', '2')
    await expect(page.locator('#slide-4')).toHaveCSS('grid-row-start', '1')
    await expect(page.locator('#slide-6')).toHaveCSS('grid-column-start', '3')
    await expect(page.locator('#slide-6')).toHaveCSS('grid-row-start', '1')
    await expect(page.getByText('Notes for Topic 1')).toBeVisible()
  })
})
