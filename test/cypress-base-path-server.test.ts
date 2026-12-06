import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import process from 'node:process'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { createBuildEnv, runPnpm, startBasePathServer, stopBasePathServer } from '../cypress/basePathServer'

const isWindows = process.platform === 'win32'
const tempDirs: string[] = []

function rawGetStatus(origin: string, rawPath: string) {
  const { hostname, port } = new URL(origin)
  return new Promise<number>((resolve, reject) => {
    const req = httpRequest(
      {
        hostname,
        port,
        path: rawPath,
        method: 'GET',
      },
      (res) => {
        res.resume()
        resolve(res.statusCode ?? 0)
      },
    )
    req.on('error', reject)
    req.end()
  })
}

function makeTempDir(prefix: string) {
  // Canonicalize symlinked temp roots (e.g. macOS `/var` -> `/private/var`)
  // so `process.cwd()` inside child processes matches test expectations.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)))
  tempDirs.push(dir)
  return dir
}

function prependPath(env: NodeJS.ProcessEnv, binDir: string) {
  const pathKeys = Object.keys(env).filter(key => /^path$/i.test(key))
  const primaryKey = pathKeys[0] ?? 'PATH'
  const current = pathKeys.map(key => env[key]).find(Boolean) ?? ''
  for (const key of pathKeys) {
    if (key !== primaryKey)
      delete env[key]
  }
  env[primaryKey] = current
    ? `${binDir}${delimiter}${current}`
    : binDir
}

function writeFakePnpm(binDir: string, options: { exitCode?: number } = {}) {
  mkdirSync(binDir, { recursive: true })
  const helperPath = join(binDir, 'helper.cjs')
  const exitCode = options.exitCode ?? 0

  writeFileSync(
    helperPath,
    [
      'const fs = require("node:fs");',
      'const out = process.env.SLIDEV_TEST_OUT;',
      'if (out) {',
      '  fs.writeFileSync(out, JSON.stringify({',
      '    argv: process.argv.slice(2),',
      '    cwd: process.cwd(),',
      '    electronRunAsNode: process.env.ELECTRON_RUN_AS_NODE ?? null,',
      '    nodeOptions: process.env.NODE_OPTIONS ?? null,',
      '  }));',
      '}',
      `process.exit(${exitCode});`,
      '',
    ].join('\n'),
  )

  if (isWindows) {
    // Use %~dp0 so cmd.exe resolves helper.cjs in UTF-16 even when the bin path
    // contains spaces, metacharacters, or non-ASCII characters.
    writeFileSync(
      join(binDir, 'pnpm.cmd'),
      `@echo off\r\n"${process.execPath}" "%~dp0helper.cjs" %*\r\n`,
    )
  }
  else {
    const shPath = join(binDir, 'pnpm')
    writeFileSync(
      shPath,
      `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/helper.cjs" "$@"\n`,
    )
    chmodSync(shPath, 0o755)
  }
}

async function flushMicrotasks(turns = 4) {
  for (let i = 0; i < turns; i++)
    await Promise.resolve()
}

describe('cypress basePathServer', () => {
  afterEach(async () => {
    await stopBasePathServer()
  })

  afterAll(() => {
    for (const dir of tempDirs) {
      rmSync(dir, {
        recursive: true,
        force: true,
        maxRetries: 3,
        retryDelay: 50,
      })
    }
  })

  describe('createBuildEnv', () => {
    it('strips ELECTRON_RUN_AS_NODE and NODE_OPTIONS regardless of key casing', () => {
      const source: NodeJS.ProcessEnv = {
        ELECTRON_RUN_AS_NODE: '1',
        electron_run_as_node: '1',
        NODE_OPTIONS: '--require=foo',
        node_options: '--inspect',
        Path: 'C:\\Tools',
        CUSTOM_VAR: 'keep',
      }

      const result = createBuildEnv(source)

      expect(result).toEqual({
        Path: 'C:\\Tools',
        CUSTOM_VAR: 'keep',
      })
      expect(source.ELECTRON_RUN_AS_NODE).toBe('1')
      expect(source.NODE_OPTIONS).toBe('--require=foo')
    })
  })

  describe('runPnpm', () => {
    it('executes pnpm shim cross-platform with spaces, Unicode, metacharacters, and isolated env', async () => {
      const root = makeTempDir('slidev-bp-')
      const binDir = join(root, isWindows ? 'bin & (1) café 日本語' : 'bin café 日本語')
      const cwdDir = join(root, 'cwd café 日本語')
      const outPath = join(root, 'result.json')
      mkdirSync(cwdDir, { recursive: true })
      writeFakePnpm(binDir)

      const prevElectron = process.env.ELECTRON_RUN_AS_NODE
      const prevNodeOptions = process.env.NODE_OPTIONS
      process.env.ELECTRON_RUN_AS_NODE = '1'
      process.env.NODE_OPTIONS = '--max-old-space-size=1024'

      try {
        const env = createBuildEnv(process.env)
        prependPath(env, binDir)
        env.SLIDEV_TEST_OUT = outPath

        const args = [
          '--filter',
          './cypress/fixtures/basic',
          'hello world',
          'a&b|c^d%TEMP%',
          'café 日本語',
          '"quoted"',
        ]

        await runPnpm(args, { cwd: cwdDir, env, stdio: 'pipe' })

        const recorded = JSON.parse(readFileSync(outPath, 'utf-8')) as {
          argv: string[]
          cwd: string
          electronRunAsNode: string | null
          nodeOptions: string | null
        }

        expect(recorded.argv).toEqual(args)
        expect(realpathSync(recorded.cwd)).toBe(cwdDir)
        expect(recorded.electronRunAsNode).toBeNull()
        expect(recorded.nodeOptions).toBeNull()
      }
      finally {
        if (prevElectron === undefined)
          delete process.env.ELECTRON_RUN_AS_NODE
        else
          process.env.ELECTRON_RUN_AS_NODE = prevElectron

        if (prevNodeOptions === undefined)
          delete process.env.NODE_OPTIONS
        else
          process.env.NODE_OPTIONS = prevNodeOptions
      }
    })

    it('rejects when pnpm exits with a non-zero exit code', async () => {
      const root = makeTempDir('slidev-bp-fail-')
      const binDir = join(root, 'bin')
      writeFakePnpm(binDir, { exitCode: 7 })

      const env = createBuildEnv(process.env)
      prependPath(env, binDir)

      await expect(
        runPnpm(['--version'], { cwd: root, env, stdio: 'pipe' }),
      ).rejects.toMatchObject({ exitCode: 7 })
    })
  })

  describe('server lifecycle', () => {
    it('serves built files under /deck/, handles SPA fallback, and guards invalid requests', async () => {
      const fixtureRoot = makeTempDir('slidev-bp-server-')
      const distDir = join(fixtureRoot, 'dist-history')
      mkdirSync(join(distDir, 'assets'), { recursive: true })
      writeFileSync(join(distDir, 'index.html'), '<html><body>slidev-deck</body></html>')
      writeFileSync(join(distDir, 'assets', 'app.js'), 'console.log("ok")')
      writeFileSync(join(fixtureRoot, 'secret.txt'), 'secret')

      const buildFixture = vi.fn(async () => {})
      const baseUrl = await startBasePathServer('history', { fixtureRoot, buildFixture })

      expect(buildFixture).toHaveBeenCalledTimes(1)
      expect(baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/deck\/$/)

      const origin = new URL(baseUrl).origin

      const indexRes = await fetch(baseUrl)
      expect(indexRes.status).toBe(200)
      expect(indexRes.headers.get('content-type')).toContain('text/html')
      expect(await indexRes.text()).toContain('slidev-deck')

      const assetRes = await fetch(`${baseUrl}assets/app.js`)
      expect(assetRes.status).toBe(200)
      expect(assetRes.headers.get('content-type')).toContain('text/javascript')

      const fallbackRes = await fetch(`${baseUrl}2`)
      expect(fallbackRes.status).toBe(200)
      expect(await fallbackRes.text()).toContain('slidev-deck')

      const outsideRes = await fetch(`${origin}/other`)
      expect(outsideRes.status).toBe(404)

      expect(await rawGetStatus(origin, '/deck/..%2fsecret.txt')).toBe(403)

      const sameUrl = await startBasePathServer('history', { fixtureRoot, buildFixture })
      expect(sameUrl).toBe(baseUrl)
      expect(buildFixture).toHaveBeenCalledTimes(1)

      expect(await stopBasePathServer()).toBeNull()
      await expect(fetch(baseUrl)).rejects.toThrow()
    })

    it('deduplicates concurrent startup calls and recovers after a build failure', async () => {
      const fixtureRoot = makeTempDir('slidev-bp-race-')
      const distDir = join(fixtureRoot, 'dist-hash')
      mkdirSync(distDir, { recursive: true })
      writeFileSync(join(distDir, 'index.html'), '<html>hash</html>')

      await expect(
        startBasePathServer('hash', {
          fixtureRoot,
          buildFixture: async () => {
            throw new Error('simulated build failure')
          },
        }),
      ).rejects.toThrow('simulated build failure')

      let releaseBuild!: () => void
      const gate = new Promise<void>((resolve) => {
        releaseBuild = resolve
      })
      const buildFixture = vi.fn(async () => {
        await gate
      })

      const p1 = startBasePathServer('hash', { fixtureRoot, buildFixture })
      const p2 = startBasePathServer('hash', { fixtureRoot, buildFixture })

      releaseBuild()
      const [url1, url2] = await Promise.all([p1, p2])

      expect(buildFixture).toHaveBeenCalledTimes(1)
      expect(url1).toBe(url2)
    })

    it('gracefully awaits pending builds on shutdown and serializes restarts for the same router mode', async () => {
      const fixtureRoot = makeTempDir('slidev-bp-stop-restart-')
      const distDir = join(fixtureRoot, 'dist-history')
      mkdirSync(distDir, { recursive: true })
      writeFileSync(join(distDir, 'index.html'), '<html>restarted</html>')

      let activeCount = 0
      let maxConcurrent = 0
      const events: string[] = []

      let notifyBuild1Entered!: () => void
      const build1Entered = new Promise<void>((resolve) => {
        notifyBuild1Entered = resolve
      })
      let releaseBuild1!: () => void
      const build1Gate = new Promise<void>((resolve) => {
        releaseBuild1 = resolve
      })

      let callIndex = 0
      const buildFixture = async () => {
        const id = ++callIndex
        activeCount++
        maxConcurrent = Math.max(maxConcurrent, activeCount)
        events.push(`start-${id}`)
        try {
          if (id === 1) {
            notifyBuild1Entered()
            await build1Gate
          }
        }
        finally {
          activeCount--
          events.push(`end-${id}`)
        }
      }

      const startup1 = startBasePathServer('history', { fixtureRoot, buildFixture })
      await build1Entered

      let stopSettled = false
      const stopPromise = stopBasePathServer().then((result) => {
        stopSettled = true
        return result
      })
      const startup2 = startBasePathServer('history', { fixtureRoot, buildFixture })

      // Neither shutdown nor restart may complete/start while build 1 is still active.
      await flushMicrotasks()
      expect(stopSettled).toBe(false)
      expect(events).toEqual(['start-1'])
      expect(maxConcurrent).toBe(1)

      // Allow build 1 to finish; shutdown completes cleanly and startup 2 runs strictly after.
      releaseBuild1()

      await expect(startup1).rejects.toThrow('Base path server was stopped during startup')
      await expect(stopPromise).resolves.toBeNull()
      expect(stopSettled).toBe(true)

      const restartedUrl = await startup2
      expect(restartedUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/deck\/$/)
      expect(events).toEqual(['start-1', 'end-1', 'start-2', 'end-2'])
      expect(maxConcurrent).toBe(1)

      const res = await fetch(restartedUrl)
      expect(res.status).toBe(200)
      expect(await res.text()).toContain('restarted')

      await expect(stopBasePathServer()).resolves.toBeNull()
      await expect(fetch(restartedUrl)).rejects.toThrow()
    })
  })
})
