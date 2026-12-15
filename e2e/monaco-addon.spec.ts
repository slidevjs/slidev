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

test.describe('Auto-detected @slidev/addon-monaco', () => {
  let tempDir: string
  let serverProc: ChildProcess | undefined
  let baseUrl: string

  test.beforeAll(async () => {
    test.setTimeout(120_000)
    tempDir = mkdtempSync(join(tmpdir(), 'slidev-monaco-e2e-'))
    writeFileSync(join(tempDir, 'slides.md'), `---
theme: none
---

# Monaco Editor

\`\`\`ts {monaco}
const greeting = 'hello-monaco-addon'
\`\`\`

---

# Monaco Runner

\`\`\`ts {monaco-run}
console.log('runner-output-42')
\`\`\`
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

  test('renders Monaco editor and executes monaco-run code cleanly', async ({ page }) => {
    const errors: Error[] = []
    page.on('pageerror', (error) => {
      if (error.name === 'NotAllowedError' && error.message.includes('Wake Lock'))
        return
      errors.push(error)
    })

    await page.goto(`${baseUrl}/1`)
    const editor = page.locator('#slideshow .slidev-page-1 .slidev-monaco-container .monaco-editor')
    await expect(editor).toBeVisible({ timeout: 30_000 })
    await expect(editor).toContainText('hello-monaco-addon', { timeout: 30_000 })

    await page.goto(`${baseUrl}/2`)
    const output = page.locator('#slideshow .slidev-page-2 .slidev-runner-output')
    await expect(output).toBeVisible({ timeout: 30_000 })
    await expect(output).toContainText('runner-output-42', { timeout: 30_000 })

    expect(errors).toEqual([])
  })
})
