import type { ChildProcess } from 'node:child_process'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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

test.describe('In-app OptionalDepPrompt (__DEV__)', () => {
  let tempDir: string
  let serverProc: ChildProcess | undefined
  let baseUrl: string

  test.beforeAll(async () => {
    test.setTimeout(120_000)
    tempDir = mkdtempSync(join(tmpdir(), 'slidev-optional-dep-e2e-'))
    writeFileSync(join(tempDir, 'slides.md'), `---
theme: none
---

# Offline-Ready Presentation

Enable \`pwa: true\` to cache slides for offline viewing.
`)
    mkdirSync(join(tempDir, 'setup'), { recursive: true })
    writeFileSync(join(tempDir, 'setup', 'vite-plugins.ts'), `export default async function (options: any) {
  await options.utils.requestOptionalDependency?.('vite-plugin-pwa', 'The "pwa" option')
  return []
}
`)

    const port = await getFreePort()
    baseUrl = `http://localhost:${port}`
    const cliBin = resolve(process.cwd(), 'packages/slidev/bin/slidev.mjs')
    const logs: string[] = []

    serverProc = spawn(
      process.execPath,
      [
        cliBin,
        join(tempDir, 'slides.md'),
        '--port',
        String(port),
      ],
      {
        cwd: tempDir,
        env: { ...process.env, CI: 'true' },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
    serverProc.stdout?.on('data', chunk => logs.push(chunk.toString()))
    serverProc.stderr?.on('data', chunk => logs.push(chunk.toString()))

    await waitForServer(`${baseUrl}/__slidev/optional-deps`, logs)
  })

  test.afterAll(async () => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill('SIGTERM')
      await new Promise<void>((resolveExit) => {
        const timer = setTimeout(() => {
          serverProc?.kill('SIGKILL')
          resolveExit()
        }, 5_000)
        serverProc?.once('exit', () => {
          clearTimeout(timer)
          resolveExit()
        })
      })
    }
    if (tempDir)
      rmSync(tempDir, { recursive: true, force: true })
  })

  test('enforces allowlist on install endpoint and renders interactive prompt with dismiss & install actions', async ({ page }) => {
    // Server-side allowlist check: arbitrary package rejected with 403
    const forbidden = await fetch(`${baseUrl}/__slidev/optional-deps/install`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageName: 'arbitrary-untrusted-package' }),
    })
    expect(forbidden.status).toBe(403)

    // Load presentation and verify prompt appears automatically
    await page.goto(`${baseUrl}/1`)
    const prompt = page.getByTestId('optional-dep-prompt')
    await expect(prompt).toBeVisible({ timeout: 20_000 })
    await expect(prompt).toContainText('Optional dependency required')
    await expect(prompt).toContainText('The "pwa" option')
    await expect(prompt).toContainText('vite-plugin-pwa')

    // Dismiss hides the prompt
    await prompt.getByRole('button', { name: 'Dismiss', exact: true }).click()
    await expect(prompt).toBeHidden()

    // Reload and verify Install button submits the allowlisted package cleanly (intercepted so CI doesn't hit npm)
    let installedPkg: string | undefined
    await page.route('**/__slidev/optional-deps/install', async (route) => {
      const body = route.request().postDataJSON() as { packageName?: string }
      installedPkg = body.packageName
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          item: {
            id: body.packageName,
            packageName: body.packageName,
            purpose: 'The "pwa" option',
            command: `pnpm add -D ${body.packageName}`,
            status: 'installed',
          },
        }),
      })
    })

    await page.reload()
    await expect(prompt).toBeVisible({ timeout: 20_000 })
    await prompt.getByRole('button', { name: 'Install' }).click()
    await expect(prompt).toContainText('Installed — reloading…')
    expect(installedPkg).toBe('vite-plugin-pwa')
  })
})

test.describe('Browser Exporter missing pptxgenjs OptionalDepPrompt (__DEV__)', () => {
  let tempDir: string
  let serverProc: ChildProcess | undefined
  let baseUrl: string

  test.beforeAll(async () => {
    test.setTimeout(120_000)
    tempDir = mkdtempSync(join(tmpdir(), 'slidev-optional-pptx-e2e-'))
    writeFileSync(join(tempDir, 'slides.md'), `---
theme: none
---

# Browser Export Slide
`)
    mkdirSync(join(tempDir, 'setup'), { recursive: true })
    // Force `pptxgenjs` to resolve to Slidev's missing-pptxgenjs virtual stub even
    // inside the monorepo where `pptxgenjs` is hoisted in workspace devDependencies.
    writeFileSync(join(tempDir, 'setup', 'vite-plugins.ts'), `export default function () {
  return [{
    name: 'e2e:missing-pptxgenjs',
    enforce: 'pre' as const,
    resolveId(id: string) {
      if (id === 'pptxgenjs')
        return '\\0slidev:missing-pptxgenjs'
    },
  }]
}
`)

    const port = await getFreePort()
    baseUrl = `http://localhost:${port}`
    const cliBin = resolve(process.cwd(), 'packages/slidev/bin/slidev.mjs')
    const logs: string[] = []

    serverProc = spawn(
      process.execPath,
      [
        cliBin,
        join(tempDir, 'slides.md'),
        '--port',
        String(port),
      ],
      {
        cwd: tempDir,
        env: { ...process.env, CI: 'true' },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
    serverProc.stdout?.on('data', chunk => logs.push(chunk.toString()))
    serverProc.stderr?.on('data', chunk => logs.push(chunk.toString()))

    await waitForServer(`${baseUrl}/__slidev/optional-deps`, logs)
  })

  test.afterAll(async () => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill('SIGTERM')
      await new Promise<void>((resolveExit) => {
        const timer = setTimeout(() => {
          serverProc?.kill('SIGKILL')
          resolveExit()
        }, 5_000)
        serverProc?.once('exit', () => {
          clearTimeout(timer)
          resolveExit()
        })
      })
    }
    if (tempDir)
      rmSync(tempDir, { recursive: true, force: true })
  })

  test('clicking PPTX without pptxgenjs opens and re-opens OptionalDepPrompt in dev mode', async ({ page }) => {
    await page.goto(`${baseUrl}/export`)
    const pptxBtn = page.getByRole('button', { name: 'PPTX', exact: true })
    await expect(pptxBtn).toBeVisible({ timeout: 20_000 })

    const prompt = page.getByTestId('optional-dep-prompt')
    await expect(prompt).toBeHidden()

    await pptxBtn.click()
    await expect(prompt).toBeVisible({ timeout: 20_000 })
    await expect(prompt).toContainText('Browser PPTX export')
    await expect(prompt).toContainText('pptxgenjs')

    // Dismissing and clicking PPTX again must re-surface the interactive install dialog
    await prompt.getByRole('button', { name: 'Dismiss', exact: true }).click()
    await expect(prompt).toBeHidden()
    await pptxBtn.click()
    await expect(prompt).toBeVisible({ timeout: 10_000 })
    await expect(prompt).toContainText('pptxgenjs')
  })
})
