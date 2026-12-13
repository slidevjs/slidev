import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import process from 'node:process'
import { NonZeroExitError } from 'tinyexec'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runPnpm, startBasePathServer, stopBasePathServer } from '../e2e/helpers/base-path-server'

function withPrependedPath(dir: string, sourceEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  let updated = false
  for (const [key, value] of Object.entries(sourceEnv)) {
    if (/^path$/i.test(key)) {
      env[key] = value
        ? `${dir}${delimiter}${value}`
        : dir
      updated = true
    }
    else {
      env[key] = value
    }
  }
  if (!updated)
    env.PATH = dir
  return env
}

async function createFakePnpmShim(binDir: string, scriptPath: string) {
  await mkdir(binDir, { recursive: true })
  if (process.platform === 'win32') {
    const shimPath = join(binDir, 'pnpm.cmd')
    await writeFile(
      shimPath,
      `@echo off\r\n"${process.execPath}" "${scriptPath}" %*\r\n`,
    )
    return shimPath
  }

  const shimPath = join(binDir, 'pnpm')
  await writeFile(
    shimPath,
    `#!/bin/sh\nexec "${process.execPath}" "${scriptPath}" "$@"\n`,
  )
  await chmod(shimPath, 0o755)
  return shimPath
}

describe('base-path-server', () => {
  const tempDirs: string[] = []

  async function makeTempDir(prefix: string) {
    const dir = await mkdtemp(join(tmpdir(), prefix))
    tempDirs.push(dir)
    return dir
  }

  afterEach(async () => {
    await stopBasePathServer()
    await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
  })

  it('executes pnpm shims in paths with spaces and forwards arguments intact', async () => {
    const rootDir = await makeTempDir('slidev base path ')
    const binDir = join(rootDir, 'bin with spaces')
    const workDir = join(rootDir, 'workspace dir')
    const recordFile = join(rootDir, 'recorded.json')
    const scriptPath = join(rootDir, 'record.mjs')

    await mkdir(workDir, { recursive: true })
    await writeFile(
      scriptPath,
      [
        'import { writeFileSync } from "node:fs"',
        `writeFileSync(${JSON.stringify(recordFile)}, JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2) }))`,
      ].join('\n'),
    )
    await createFakePnpmShim(binDir, scriptPath)

    const args = [
      '--filter',
      './e2e/fixtures/basic',
      'build',
      '--base',
      '/deck/',
      '--out',
      'dist with spaces',
    ]

    await runPnpm(args, {
      cwd: workDir,
      env: withPrependedPath(binDir),
      stdio: 'pipe',
    })

    const recorded = JSON.parse(await readFile(recordFile, 'utf8'))
    expect(await realpath(recorded.cwd)).toBe(await realpath(workDir))
    expect(recorded.args).toEqual(args)
  })

  it('propagates non-zero subprocess exit codes', async () => {
    const rootDir = await makeTempDir('slidev-pnpm-fail-')
    const binDir = join(rootDir, 'bin')
    const scriptPath = join(rootDir, 'fail.mjs')

    await writeFile(scriptPath, 'process.exit(23)\n')
    await createFakePnpmShim(binDir, scriptPath)

    let caught: unknown
    try {
      await runPnpm(['build'], {
        cwd: rootDir,
        env: withPrependedPath(binDir),
        stdio: 'pipe',
      })
    }
    catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(NonZeroExitError)
    expect((caught as NonZeroExitError).exitCode).toBe(23)
  })

  it('deduplicates concurrent startups, serves under /deck/, and stops cleanly', async () => {
    const fixtureRoot = await makeTempDir('slidev-bp-server-')
    const distDir = join(fixtureRoot, 'dist-history')
    await mkdir(distDir, { recursive: true })
    await writeFile(join(distDir, 'index.html'), '<!doctype html><html><body>slidev-deck</body></html>')

    let releaseBuild!: () => void
    const gate = new Promise<void>((resolve) => {
      releaseBuild = resolve
    })
    const buildFixture = vi.fn(async () => {
      await gate
    })

    const p1 = startBasePathServer('history', { fixtureRoot, buildFixture })
    const p2 = startBasePathServer('history', { fixtureRoot, buildFixture })
    releaseBuild()

    const [url1, url2] = await Promise.all([p1, p2])
    expect(url1).toBe(url2)
    expect(buildFixture).toHaveBeenCalledTimes(1)

    const okRes = await fetch(`${url1}1`)
    expect(okRes.status).toBe(200)
    expect(await okRes.text()).toContain('slidev-deck')

    const origin = new URL(url1).origin
    const outsideRes = await fetch(`${origin}/outside`)
    expect(outsideRes.status).toBe(404)

    await stopBasePathServer()
    await expect(fetch(url1)).rejects.toThrow()
  })

  it('aborts in-flight startups cleanly when stopBasePathServer is called mid-build', async () => {
    const fixtureRoot = await makeTempDir('slidev-bp-stop-')
    const distDir = join(fixtureRoot, 'dist-hash')
    await mkdir(distDir, { recursive: true })
    await writeFile(join(distDir, 'index.html'), '<!doctype html><html><body>stopped</body></html>')

    let markBuildEntered!: () => void
    const buildEntered = new Promise<void>((resolve) => {
      markBuildEntered = resolve
    })
    let releaseBuild!: () => void
    const buildGate = new Promise<void>((resolve) => {
      releaseBuild = resolve
    })

    const startup = startBasePathServer('hash', {
      fixtureRoot,
      buildFixture: async () => {
        markBuildEntered()
        await buildGate
      },
    })

    await buildEntered
    const stopPromise = stopBasePathServer()
    releaseBuild()

    await expect(startup).rejects.toThrow('Base path server was stopped during startup')
    await expect(stopPromise).resolves.toBeUndefined()
  })
})
