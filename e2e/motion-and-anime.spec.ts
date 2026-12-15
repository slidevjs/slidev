import type { ChildProcess } from 'node:child_process'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { expect, test } from '@playwright/test'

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

test.describe('Built-in @slidev/addon-vueuse-motion and @slidev/addon-anime', () => {
  let tempDir: string
  let serverProc: ChildProcess | undefined
  let baseUrl: string

  test.beforeAll(async () => {
    test.setTimeout(120_000)
    tempDir = mkdtempSync(join(tmpdir(), 'slidev-motion-anime-e2e-'))
    writeFileSync(join(tempDir, 'slides.md'), `---
theme: none
---

# Motion Slide

<div
  id="motion-box"
  v-motion
  :initial="{ x: -80, opacity: 0 }"
  :enter="{ x: 0, opacity: 1, transition: { duration: 120 } }"
  :click-1="{ x: 60, transition: { duration: 120 } }"
>
  VueUse Motion
</div>

<div v-click="1" id="motion-click-marker">Click 1</div>

---

# Anime Directive Slide

<div
  id="anime-shorthand"
  v-anime="{ x: [-80, 0], opacity: [0, 1], duration: 120 }"
>
  Anime Shorthand
</div>

<div
  id="anime-clicks"
  v-anime
  :initial="{ x: -40, opacity: 0 }"
  :enter="{ x: 0, opacity: 1, duration: 120 }"
  :click-1="{ x: 75, duration: 120 }"
  :click-2-3="{ y: 35, duration: 120 }"
>
  Anime Clicks
</div>

---

# Anime Composables Slide

<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { useAnime, useAnimeTimeline } from '@slidev/addon-anime'

const boxRef = useTemplateRef('boxRef')
const timelineRef = useTemplateRef('timelineRef')

useAnime(boxRef, {
  x: [-60, 0],
  opacity: [0, 1],
  duration: 120,
})

useAnimeTimeline((tl) => {
  if (!timelineRef.value)
    return
  tl.add(timelineRef.value, { x: 90, duration: 120 })
    .label('step1')
}, {
  clicks: { 1: 'step1' },
})
</script>

<div ref="boxRef" id="composable-box">useAnime Box</div>
<div ref="timelineRef" id="timeline-box">useAnimeTimeline Box</div>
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

  test('animates v-motion, v-anime, and composables across clicks and print mode', async ({ page }) => {
    const errors: Error[] = []
    page.on('pageerror', (error) => {
      if (error.name === 'NotAllowedError' && error.message.includes('Wake Lock'))
        return
      errors.push(error)
    })

    // Slide 1: v-motion
    await page.goto(`${baseUrl}/1`)
    const motionBox = page.locator('#slideshow .slidev-page-1 #motion-box')
    await expect(motionBox).toBeVisible({ timeout: 30_000 })
    await expect.poll(async () => {
      return await motionBox.evaluate(el => Number.parseFloat(getComputedStyle(el).opacity))
    }, { timeout: 10_000 }).toBeCloseTo(1, 1)

    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => {
      return await motionBox.evaluate((el) => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform)
        return Math.round(matrix.m41)
      })
    }, { timeout: 10_000 }).toBe(60)

    // Slide 2: v-anime shorthand + click states + clean DOM attributes
    await page.keyboard.press('ArrowRight')
    const animeShorthand = page.locator('#slideshow .slidev-page-2 #anime-shorthand')
    const animeClicks = page.locator('#slideshow .slidev-page-2 #anime-clicks')
    await expect(animeShorthand).toBeVisible({ timeout: 15_000 })

    // Variant props must not leak as DOM attributes
    const leakedAttrs = await animeClicks.evaluate(el => ({
      initial: el.getAttribute('initial'),
      enter: el.getAttribute('enter'),
      click1: el.getAttribute('click-1'),
      click23: el.getAttribute('click-2-3'),
    }))
    expect(leakedAttrs).toEqual({
      initial: null,
      enter: null,
      click1: null,
      click23: null,
    })

    await expect.poll(async () => {
      return await animeShorthand.evaluate(el => Number.parseFloat(getComputedStyle(el).opacity))
    }, { timeout: 10_000 }).toBeCloseTo(1, 1)

    // Click 1 (auto-registered by v-anime :click-1)
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => {
      return await animeClicks.evaluate((el) => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform)
        return Math.round(matrix.m41)
      })
    }, { timeout: 10_000 }).toBe(75)

    // Click 2 (auto-registered by v-anime :click-2-3)
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => {
      return await animeClicks.evaluate((el) => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform)
        return {
          x: Math.round(matrix.m41),
          y: Math.round(matrix.m42),
        }
      })
    }, { timeout: 10_000 }).toEqual({ x: 75, y: 35 })

    // Slide 3: useAnime + useAnimeTimeline composables (click 3 ends :click-2-3, next advances to slide 3)
    await page.goto(`${baseUrl}/3`)
    const composableBox = page.locator('#slideshow .slidev-page-3 #composable-box')
    const timelineBox = page.locator('#slideshow .slidev-page-3 #timeline-box')
    await expect(composableBox).toBeVisible({ timeout: 15_000 })
    await expect.poll(async () => {
      return await composableBox.evaluate(el => Number.parseFloat(getComputedStyle(el).opacity))
    }, { timeout: 10_000 }).toBeCloseTo(1, 1)

    // Click 1 (auto-registered by useAnimeTimeline clicks option)
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => {
      return await timelineBox.evaluate((el) => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform)
        return Math.round(matrix.m41)
      })
    }, { timeout: 10_000 }).toBe(90)

    // Print/export mode: all slides render immediately at final frame
    await page.goto(`${baseUrl}/export`)
    const printMotionBox = page.locator('#export-content .slidev-page-1 #motion-box')
    const printAnimeShorthand = page.locator('#export-content .slidev-page-2 #anime-shorthand')
    const printComposableBox = page.locator('#export-content .slidev-page-3 #composable-box')
    await expect(printAnimeShorthand).toBeVisible({ timeout: 15_000 })
    expect(await printMotionBox.evaluate(el => Number.parseFloat(getComputedStyle(el).opacity))).toBeCloseTo(1, 1)
    expect(await printAnimeShorthand.evaluate(el => Number.parseFloat(getComputedStyle(el).opacity))).toBeCloseTo(1, 1)
    expect(await printComposableBox.evaluate(el => Number.parseFloat(getComputedStyle(el).opacity))).toBeCloseTo(1, 1)

    expect(errors).toEqual([])
  })
})
