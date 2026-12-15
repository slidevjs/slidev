import type { Page } from '@playwright/test'
import type { ChildProcess } from 'node:child_process'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { expect, test } from '@playwright/test'
import { revealNavControls } from './helpers/nav'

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

async function expectMermaidRectFill(
  page: Page,
  slideNo: number,
  expected: string,
  negate = false,
) {
  const diagram = page.locator(`#slideshow .slidev-page-${slideNo} .mermaid svg`)
  await expect(diagram).toBeVisible({ timeout: 30_000 })
  const getFill = () => diagram.evaluate((svg) => {
    const rect = svg.querySelector('.node rect, rect')
    return rect
      ? getComputedStyle(rect).fill
      : null
  })
  if (negate)
    await expect.poll(getFill, { timeout: 10_000 }).not.toBe(expected)
  else
    await expect.poll(getFill, { timeout: 10_000 }).toBe(expected)
}

test.describe('Mermaid theme precedence with setup/mermaid.ts', () => {
  let tempDir: string
  let serverProc: ChildProcess | undefined
  let baseUrl: string

  test.beforeAll(async () => {
    test.setTimeout(120_000)
    tempDir = mkdtempSync(join(tmpdir(), 'slidev-mermaid-setup-'))
    mkdirSync(join(tempDir, 'setup'), { recursive: true })

    writeFileSync(join(tempDir, 'setup/mermaid.ts'), `export default () => ({
  theme: 'base',
  themeVariables: {
    primaryColor: '#BB2528',
    primaryTextColor: '#ffffff',
    primaryBorderColor: '#7C0000',
    lineColor: '#F8B229',
    secondaryColor: '#006100',
    tertiaryColor: '#ffffff',
  },
})
`)

    writeFileSync(join(tempDir, 'slides.md'), `---
theme: none
---

# Setup Base Theme

\`\`\`mermaid
graph TD
  A[Start] --> B[End]
\`\`\`

---

# Per-diagram Override

\`\`\`mermaid {theme: 'neutral'}
graph TD
  C[Neutral] --> D[Node]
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

  test('keeps setup/mermaid.ts base theme and primaryColor under dark mode and allows per-diagram overrides', async ({ browser }) => {
    const darkContext = await browser.newContext({ colorScheme: 'dark' })
    try {
      const darkPage = await darkContext.newPage()

      await darkPage.goto(`${baseUrl}/1`)
      await expectMermaidRectFill(darkPage, 1, 'rgb(187, 37, 40)')

      await darkPage.goto(`${baseUrl}/2`)
      await expectMermaidRectFill(darkPage, 2, 'rgb(187, 37, 40)', true)
    }
    finally {
      await darkContext.close()
    }

    const lightContext = await browser.newContext({ colorScheme: 'light' })
    try {
      const lightPage = await lightContext.newPage()

      await lightPage.goto(`${baseUrl}/1`)
      await expectMermaidRectFill(lightPage, 1, 'rgb(187, 37, 40)')

      // Toggle dark mode in the UI and confirm configured base theme remains active
      const nav = await revealNavControls(lightPage)
      await nav.getByTitle('Switch to dark mode theme').click()
      await expect(lightPage.locator('html')).toHaveClass(/dark/)
      await expectMermaidRectFill(lightPage, 1, 'rgb(187, 37, 40)')
    }
    finally {
      await lightContext.close()
    }
  })
})
