import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'

const run = promisify(execFile)
const cli = fileURLToPath(new URL('../packages/slidev/bin/slidev.mjs', import.meta.url))

test('standalone HTML export opens offline via file:// with inlined assets and interactivity', async ({ page }) => {
  test.setTimeout(120_000)

  const workDir = await fs.mkdtemp(join(tmpdir(), 'slidev-html-e2e-'))
  const isolatedDir = await fs.mkdtemp(join(tmpdir(), 'slidev-html-isolated-'))

  try {
    await fs.mkdir(join(workDir, 'public'), { recursive: true })
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#3b82f6"/></svg>'
    await fs.writeFile(join(workDir, 'public/logo.svg'), svg)
    await fs.writeFile(join(workDir, 'local.svg'), svg)
    await fs.writeFile(join(workDir, 'slides.md'), `---
theme: none
title: Standalone HTML E2E
monaco: false
favicon: /logo.svg
fonts:
  provider: none
---

# Slide One

<img id="pub-img" src="/logo.svg" width="64" height="64">
<img id="rel-img" src="./local.svg" width="64" height="64">
<div id="bg-box" class="bg-box"></div>
<p id="click-item" v-click>Revealed text</p>

<style>
.bg-box { width: 64px; height: 64px; background: url("/logo.svg") no-repeat; }
</style>

---
export: false
---

# Secret Excluded Slide

---

# Slide Two

<script setup>
import { ref } from 'vue'
const count = ref(0)
</script>

<button id="counter" @click="count++">Count: {{ count }}</button>
`)

    const outFile = join(workDir, 'standalone.html')
    await run(process.execPath, [
      cli,
      'export',
      '--format',
      'html',
      '--output',
      outFile,
      'slides.md',
    ], {
      cwd: workDir,
      timeout: 110_000,
    })

    const html = await fs.readFile(outFile, 'utf8')
    expect(html).not.toContain('Secret Excluded Slide')

    // Copy to an isolated empty directory so no sibling/public files exist
    const isolatedHtml = join(isolatedDir, 'standalone.html')
    await fs.copyFile(outFile, isolatedHtml)
    const fileUrl = pathToFileURL(isolatedHtml).href

    const errors: string[] = []
    const externalRequests: string[] = []
    page.on('pageerror', err => errors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error')
        errors.push(msg.text())
    })
    page.on('request', (req) => {
      const url = req.url()
      if (!url.startsWith('data:') && !url.startsWith('blob:') && url !== fileUrl)
        externalRequests.push(url)
    })

    await page.goto(fileUrl, { waitUntil: 'networkidle' })
    await expect(page.getByRole('heading', { name: 'Slide One' })).toBeVisible()

    expect(await page.locator('#pub-img').evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
    expect(await page.locator('#rel-img').evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
    expect(await page.locator('#bg-box').evaluate(el => getComputedStyle(el).backgroundImage)).toContain('data:image/svg+xml')

    await expect(page.locator('#click-item')).toHaveClass(/slidev-vclick-hidden/)
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('#click-item')).not.toHaveClass(/slidev-vclick-hidden/)

    await page.keyboard.press('ArrowRight')
    await expect(page.locator('#counter')).toHaveText('Count: 0')
    expect(new URL(page.url()).hash).toBe('#/2')
    await page.click('#counter')
    await expect(page.locator('#counter')).toHaveText('Count: 1')

    expect(externalRequests).toEqual([])
    expect(errors).toEqual([])
  }
  finally {
    await fs.rm(workDir, { recursive: true, force: true })
    await fs.rm(isolatedDir, { recursive: true, force: true })
  }
})
