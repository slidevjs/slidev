import type { RootsInfo } from '@slidev/types'
import { existsSync, lstatSync, readdirSync, readlinkSync, realpathSync } from 'node:fs'
import { copyFile, readFile } from 'node:fs/promises'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { detect, getGlobalAgent, parseNi, run, serializeCommand } from '@antfu/ni'
import { ensurePrefix, slash, toArray, uniq } from '@antfu/utils'
import { isPathInsideRoots } from '@slidev/parser/fs'
import { underline, yellow } from 'ansis'
import globalDirs from 'global-directory'
import { resolve as resolveModuleUrl, resolvePath } from 'mlly'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'pathe'
import prompts from 'prompts'
import { resolveGlobal } from 'resolve-global'
import { findClosestPkgJsonPath, findDepPkgJsonPath } from 'vitefu'

type Agent = Parameters<typeof parseNi>[0]

const RE_PATH_SEPARATOR = /[/\\]/
const RE_SAFE_PKG_NAME = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/

const LOCKFILE_AGENTS: ReadonlyArray<readonly [string, Agent]> = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['deno.lock', 'deno'],
]

const KNOWN_PM_NAMES: Record<string, Agent> = {
  npm: 'npm',
  pnpm: 'pnpm',
  yarn: 'yarn',
  bun: 'bun',
  deno: 'deno',
}

/**
 * Resolve a path to its canonical filesystem representation (following symlinks
 * and normalizing drive/directory casing on case-insensitive filesystems) so
 * Slidev roots match Vite's resolved `config.root` and plugin glob patterns.
 */
export function canonicalPath(filePath: string): string {
  try {
    return slash(realpathSync.native(filePath))
  }
  catch {
    try {
      return slash(realpathSync(filePath))
    }
    catch {
      return slash(filePath)
    }
  }
}

const cliRoot = canonicalPath(fileURLToPath(new URL('..', import.meta.url)))

/**
 * Detect the `node_modules/` directory the running slidev binary was
 * dispatched from. The simple `findDepPkgJsonPath(name, cliRoot)` walk fails
 * in pnpm v11+ global installs because `cliRoot` is the realpath inside the
 * content-addressable store, with no path back to the install directory. The
 * invocation path (`process.argv[1]`), however, is one of:
 *
 * - `{PNPM_HOME}/v11/{hash}/node_modules/@slidev/cli/bin/slidev.mjs` — pnpm
 *   v11 globals dispatch through a shell shim in `{PNPM_HOME}/bin/` that exec's
 *   `node` with this argv[1].
 * - `{globals}/node_modules/@slidev/cli/bin/slidev.mjs` — npm/yarn globals,
 *   where the bin is a fs symlink and the resolved script path keeps the
 *   `node_modules` segment.
 * - `./node_modules/.bin/slidev` — local project, where Node resolves the
 *   `.bin` symlink before populating argv[1].
 *
 * Returns the trailing `node_modules` directory of that path, or `undefined`
 * if `argv1` doesn't pass through one.
 *
 * Exported for tests.
 */
export function findInvocationNodeModulesPath(argv1: string | undefined): string | undefined {
  if (!argv1)
    return undefined
  // Direct hit on the literal path passed to Node.
  const direct = resolve(argv1)
  const segment = `${sep}node_modules${sep}`
  const directIdx = direct.lastIndexOf(segment)
  if (directIdx >= 0)
    return direct.slice(0, directIdx + 1 + 'node_modules'.length)
  // Fall back to following an fs symlink chain (covers the legacy `.bin`
  // symlink layout where argv[1] is a path *to* the symlink itself).
  let current = direct
  for (let i = 0; i < 16; i++) {
    let stat
    try {
      stat = lstatSync(current)
    }
    catch {
      return undefined
    }
    if (!stat.isSymbolicLink())
      return undefined
    const target = readlinkSync(current)
    // `readlinkSync` returns the target verbatim — possibly with the *wrong*
    // separator on Windows (e.g. a target written with `/` by a cross-platform
    // tool). Resolve through the symlink's directory in every case so the
    // separator-sensitive `node_modules` scan below sees a platform-normalized
    // path.
    current = resolve(dirname(current), target)
    const idx = current.lastIndexOf(segment)
    if (idx >= 0)
      return current.slice(0, idx + 1 + 'node_modules'.length)
  }
  return undefined
}

/**
 * Candidate `node_modules` directories to search when slidev is installed
 * globally. Always includes the invocation's own `node_modules` (the install
 * group `@slidev/cli` lives in), plus every sibling install group's
 * `node_modules` so cross-group lookups can succeed.
 *
 * pnpm v11 lays globals out as `{root}/v11/{hash}/node_modules/...`; each
 * `pnpm add -g <pkg>` invocation creates its own `{hash}` directory even
 * when multiple packages are listed in one call. Walking the parent of the
 * cli's install group lets us discover packages that landed in sibling
 * groups (e.g. a theme installed alongside `@slidev/cli`).
 *
 * Exported for tests.
 */
export function computeInvocationSearchPaths(ownNodeModules: string | undefined): string[] {
  if (!ownNodeModules)
    return []
  const paths = [ownNodeModules]
  const installDir = dirname(ownNodeModules)
  const globalRoot = dirname(installDir)
  if (!globalRoot || globalRoot === installDir)
    return paths
  let siblings: string[]
  try {
    siblings = readdirSync(globalRoot)
  }
  catch {
    return paths
  }
  for (const sib of siblings) {
    const sibInstall = join(globalRoot, sib)
    if (sibInstall === installDir)
      continue
    const sibNm = join(sibInstall, 'node_modules')
    try {
      if (lstatSync(sibNm).isDirectory())
        paths.push(sibNm)
    }
    catch { }
  }
  return paths
}

const invocationNodeModules = findInvocationNodeModulesPath(process.argv[1])
const invocationSearchPaths = computeInvocationSearchPaths(invocationNodeModules)

export const isInstalledGlobally: { value?: boolean } = {}

/**
 * Resolve path for import url on Vite client side
 */
export async function resolveImportUrl(id: string) {
  return toAtFS(await resolveImportPath(id, true))
}

export function toAtFS(path: string) {
  return `/@fs${ensurePrefix('/', slash(path))}`
}

/**
 * Find the actual path of the import. If Slidev is installed globally, it will also search globally.
 */
export async function resolveImportPath(importName: string, ensure: true): Promise<string>
export async function resolveImportPath(importName: string, ensure?: boolean): Promise<string | undefined>
export async function resolveImportPath(importName: string, ensure = false) {
  try {
    return await resolvePath(importName, {
      url: import.meta.url,
    })
  }
  catch { }

  if (isInstalledGlobally.value) {
    for (const nm of invocationSearchPaths) {
      try {
        return await resolvePath(importName, {
          url: pathToFileURL(`${nm}${sep}`),
        })
      }
      catch { }
    }
    try {
      return resolveGlobal(importName)
    }
    catch { }
  }

  if (ensure)
    throw new Error(`Failed to resolve package "${importName}"`)
}

/**
 * Import an optional dependency (typically an optional peer dependency such as
 * `vite-plugin-pwa`) that the user may or may not have installed. Resolution is
 * attempted, in order, from the user's project root, the workspace root, the
 * global registry (when Slidev runs globally), and finally the cli's own
 * dependencies. Returns `undefined` when the package can't be resolved anywhere.
 */
export async function importOptionalDependency<T = any>(name: string): Promise<T | undefined> {
  const roots: string[] = []
  try {
    const { userRoot, userProjectRoot, userWorkspaceRoot } = await getRoots()
    roots.push(...uniq([
      userRoot,
      ...(userProjectRoot
        ? [userProjectRoot]
        : []),
      userWorkspaceRoot,
    ]))
  }
  catch { }

  for (const root of roots) {
    try {
      return await import(await resolveModuleUrl(name, { url: pathToFileURL(`${root}${sep}`).href }))
    }
    catch { }
  }

  if (isInstalledGlobally.value) {
    for (const nm of invocationSearchPaths) {
      try {
        return await import(await resolveModuleUrl(name, { url: pathToFileURL(`${nm}${sep}`).href }))
      }
      catch { }
    }
    try {
      return await import(resolveGlobal(name))
    }
    catch { }
  }

  try {
    return await import(name)
  }
  catch { }

  return undefined
}

function optionalInstallArgs(pkgNames: string | string[], dev: boolean): string[] {
  const pkgs = toArray(pkgNames)
  if (isInstalledGlobally.value)
    return ['-g', ...pkgs]
  return dev
    ? ['-D', ...pkgs]
    : pkgs
}

/**
 * Detect the package manager for `cwd`, giving explicit lockfiles precedence
 * over config files such as `pnpm-workspace.yaml` (which starter templates may
 * include even in npm projects). Falls back to `package.json#packageManager`,
 * then `@antfu/ni`'s `detect()`, and finally `'npm'`.
 */
export async function detectPackageManager(cwd?: string): Promise<Agent> {
  let current = resolve(cwd ?? process.cwd())
  let pkgManagerFallback: Agent | undefined

  while (true) {
    for (const [lockfile, agent] of LOCKFILE_AGENTS) {
      if (existsSync(join(current, lockfile)))
        return agent
    }

    if (!pkgManagerFallback) {
      const pkgPath = join(current, 'package.json')
      if (existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(await readFile(pkgPath, 'utf-8')) as { packageManager?: unknown }
          if (typeof pkg.packageManager === 'string') {
            const name = pkg.packageManager.split('@')[0]
            if (name in KNOWN_PM_NAMES)
              pkgManagerFallback = KNOWN_PM_NAMES[name]
          }
        }
        catch { }
      }
    }

    const parent = dirname(current)
    if (!parent || parent === current)
      break
    current = parent
  }

  if (pkgManagerFallback)
    return pkgManagerFallback

  try {
    return (await detect({ cwd, programmatic: true })) || 'npm'
  }
  catch {
    return 'npm'
  }
}

/**
 * Build the human-readable CLI command to install one or more optional packages
 * with the detected package manager (e.g. `pnpm add -D vite-plugin-pwa`).
 */
export async function getOptionalInstallCommand(
  pkgNames: string | string[],
  cwd?: string,
  dev = true,
): Promise<string> {
  const args = optionalInstallArgs(pkgNames, dev)
  try {
    const agent = isInstalledGlobally.value
      ? await getGlobalAgent()
      : await detectPackageManager(cwd)
    const resolved = await parseNi(agent, args)
    const serialized = serializeCommand(resolved)
    if (serialized)
      return serialized
  }
  catch { }
  return `npm i ${args.join(' ')}`
}

/**
 * Install one or more optional packages using `@antfu/ni`, globally when Slidev
 * itself is installed globally, or in the user's project otherwise.
 */
export async function installOptionalPackage(
  pkgNames: string | string[],
  cwd?: string,
  dev = true,
): Promise<void> {
  const args = optionalInstallArgs(pkgNames, dev)
  const runOptions = {
    ...(cwd
      ? { cwd }
      : {}),
    programmatic: true,
  }
  if (isInstalledGlobally.value) {
    await run(parseNi, args, runOptions)
    return
  }
  const agent = await detectPackageManager(cwd)
  await run((_detected, runArgs, ctx) => parseNi(agent, runArgs, ctx), args, runOptions)
}

export interface PromptOptionalInstallHooks {
  isTTY?: boolean
  prompt?: (message: string) => Promise<boolean>
  install?: (pkgName: string) => Promise<void>
  exit?: (code: number) => never | void
  logError?: (message: string) => void
  cwd?: string
}

/**
 * Prompt the user to install one or more missing optional dependencies, then
 * install them with the detected package manager. Exits the process when the
 * user declines or when stdin isn't interactive (so it can't prompt).
 *
 * `purpose` describes why the package is needed, e.g. `The "pwa" option`.
 */
export async function promptForOptionalInstallation(
  pkgNames: string | string[],
  purpose: string,
  hooks: PromptOptionalInstallHooks = {},
): Promise<void> {
  const pkgs = toArray(pkgNames)
  const plural = pkgs.length > 1
  const pkgLabel = pkgs.join(', ')
  const pkgWord = plural ? 'packages' : 'package'
  const verb = plural ? 'are' : 'is'
  const pronoun = plural ? 'them' : 'it'
  const isTTY = hooks.isTTY ?? Boolean(process.stdin.isTTY)
  const exit = hooks.exit ?? (code => process.exit(code))
  const logError = hooks.logError ?? (msg => console.error(msg))

  // Check if stdin is available for prompts (i.e., is a TTY)
  if (!isTTY) {
    const command = await getOptionalInstallCommand(pkgs, hooks.cwd)
    logError(
      `${purpose} requires the "${pkgLabel}" ${pkgWord}, which ${verb} not installed, and cannot prompt for installation. `
      + `Install ${pronoun} with \`${command}\` and try again.`,
    )
    exit(1)
    return
  }

  const message = `${purpose} requires the "${yellow(pkgLabel)}" ${pkgWord}, which ${verb} not installed ${underline(isInstalledGlobally.value ? 'globally' : 'in your project')}. Install ${pronoun} now?`
  const confirm = hooks.prompt
    ? await hooks.prompt(message)
    : Boolean((await prompts({
        name: 'confirm',
        initial: 'Y',
        type: 'confirm',
        message,
      })).confirm)

  if (!confirm) {
    exit(1)
    return
  }

  if (hooks.install) {
    for (const pkg of pkgs)
      await hooks.install(pkg)
  }
  else {
    await installOptionalPackage(pkgs, hooks.cwd)
  }
}

/**
 * Load an optional dependency, prompting to install it via the CLI if missing.
 */
export async function ensureOptionalDependency<T = any>(
  pkgName: string,
  purpose: string,
  hooks: PromptOptionalInstallHooks = {},
): Promise<T> {
  const existing = await importOptionalDependency<T>(pkgName)
  if (existing)
    return existing

  await promptForOptionalInstallation(pkgName, purpose, hooks)
  const installed = await importOptionalDependency<T>(pkgName)
  if (!installed)
    throw new Error(`[slidev] Failed to resolve "${pkgName}", which is required by ${purpose}.`)
  return installed
}

/**
 * Find the root of the package. If Slidev is installed globally, it will also search globally.
 */
export async function findPkgRoot(dep: string, parent: string, ensure: true): Promise<string>
export async function findPkgRoot(dep: string, parent: string, ensure?: boolean): Promise<string | undefined>
export async function findPkgRoot(dep: string, parent: string, ensure = false) {
  const pkgJsonPath = await findDepPkgJsonPath(dep, parent)
  const path = pkgJsonPath
    ? dirname(pkgJsonPath)
    : isInstalledGlobally.value
      ? await findGlobalPkgRoot(dep, false)
      : undefined
  if (ensure && !path)
    throw new Error(`Failed to resolve package "${dep}"`)
  return path
    ? canonicalPath(path)
    : undefined
}

/**
 * Resolve an optional official addon package root across user/project/CLI/global
 * locations without prompting for installation when missing.
 */
export async function findOptionalPkgRoot(dep: string, searchRoots: string[]): Promise<string | undefined> {
  for (const root of [...searchRoots, cliRoot]) {
    const pkgRoot = await findPkgRoot(dep, root)
    if (pkgRoot)
      return pkgRoot
  }
  return undefined
}

export async function findGlobalPkgRoot(name: string, ensure: true): Promise<string>
export async function findGlobalPkgRoot(name: string, ensure?: boolean): Promise<string | undefined>
export async function findGlobalPkgRoot(name: string, ensure = false) {
  const localPath = await findDepPkgJsonPath(name, cliRoot)
  if (localPath)
    return dirname(localPath)
  for (const nm of invocationSearchPaths) {
    const direct = join(nm, ...name.split('/'), 'package.json')
    if (existsSync(direct))
      return dirname(direct)
    const walked = await findDepPkgJsonPath(name, nm)
    if (walked)
      return dirname(walked)
  }
  const yarnPath = join(globalDirs.yarn.packages, name)
  if (existsSync(`${yarnPath}/package.json`))
    return yarnPath
  const npmPath = join(globalDirs.npm.packages, name)
  if (existsSync(`${npmPath}/package.json`))
    return npmPath
  if (ensure)
    throw new Error(`Failed to resolve global package "${name}"`)
}

export async function resolveEntry(entryRaw: string) {
  if (!existsSync(entryRaw) && !entryRaw.endsWith('.md') && !RE_PATH_SEPARATOR.test(entryRaw))
    entryRaw += '.md'
  const entry = resolve(entryRaw)
  if (!existsSync(entry)) {
    // Check if stdin is available for prompts (i.e., is a TTY)
    if (!process.stdin.isTTY) {
      console.error(`Entry file "${entry}" does not exist and cannot prompt for confirmation`)
      process.exit(1)
    }
    const { create } = await prompts({
      name: 'create',
      type: 'confirm',
      initial: 'Y',
      message: `Entry file ${yellow(`"${entry}"`)} does not exist, do you want to create it?`,
    })
    if (create)
      await copyFile(resolve(cliRoot, 'template.md'), entry)
    else
      process.exit(0)
  }
  return canonicalPath(entry)
}

/**
 * Create a resolver for theme or addon
 */
export function createResolver(type: 'theme' | 'addon', officials: Record<string, string>) {
  async function promptForInstallation(pkgName: string) {
    // Check if stdin is available for prompts (i.e., is a TTY)
    if (!process.stdin.isTTY) {
      console.error(`The ${type} "${pkgName}" was not found and cannot prompt for installation`)
      process.exit(1)
    }

    const { confirm } = await prompts({
      name: 'confirm',
      initial: 'Y',
      type: 'confirm',
      message: `The ${type} "${pkgName}" was not found ${underline(isInstalledGlobally.value ? 'globally' : 'in your project')}, do you want to install it now?`,
    })

    if (!confirm)
      process.exit(1)

    if (isInstalledGlobally.value)
      await run(parseNi, ['-g', pkgName])
    else
      await run(parseNi, [pkgName])
  }

  return async function (name: string, importer: string): Promise<[name: string, root: string | null]> {
    const { userRoot, userWorkspaceRoot } = await getRoots()

    if (name === 'none')
      return ['', null]

    if (name.startsWith('@/') || name[0] === '.' || (name[0] !== '@' && name.includes('/'))) {
      const root = canonicalPath(name.startsWith('@/')
        ? resolve(userRoot, name.slice(2))
        : resolve(dirname(importer), name))
      if (!isPathInsideRoots(root, [userWorkspaceRoot, userRoot]))
        throw new Error(`Local ${type} must be inside the workspace`)
      return [name, root]
    }

    // Validate that the name is a safe npm package name before resolving
    if (!RE_SAFE_PKG_NAME.test(name))
      throw new Error(`Invalid ${type} name "${name}". Only valid npm package names are allowed.`)

    // search for local packages first
    {
      const possiblePkgNames = [name]

      if (!name.includes('/') && !name.startsWith('@')) {
        possiblePkgNames.unshift(
          `@slidev/${type}-${name}`,
          `slidev-${type}-${name}`,
        )
      }

      const officialPkgs = new Set(Object.values(officials))

      for (const pkgName of possiblePkgNames) {
        const pkgRoot = await findPkgRoot(pkgName, importer)
          ?? (officialPkgs.has(pkgName)
            ? await findPkgRoot(pkgName, cliRoot)
            : undefined)
        if (pkgRoot)
          return [pkgName, pkgRoot]
      }
    }

    // fallback to prompt install
    const pkgName = officials[name] ?? (name[0] === '@'
      ? name
      : `slidev-${type}-${name}`)
    await promptForInstallation(pkgName)
    return [pkgName, await findPkgRoot(pkgName, importer, true)]
  }
}

async function getUserPkgJson(userRoot: string) {
  const path = resolve(userRoot, 'package.json')
  if (existsSync(path))
    return JSON.parse(await readFile(path, 'utf-8')) as Record<string, any>
  return {}
}

// npm: https://docs.npmjs.com/cli/v7/using-npm/workspaces#installing-workspaces
// yarn: https://classic.yarnpkg.com/en/docs/workspaces/#toc-how-to-use-it
async function hasWorkspacePackageJSON(root: string): Promise<boolean> {
  const path = join(root, 'package.json')
  if (!existsSync(path))
    return false
  const content = JSON.parse(await readFile(path, 'utf-8')) || {}
  return !!content.workspaces
}

function hasRootFile(root: string): boolean {
  // https://github.com/vitejs/vite/issues/2820#issuecomment-812495079
  const ROOT_FILES = [
    // '.git',

    // https://pnpm.js.org/workspaces/
    'pnpm-workspace.yaml',

    // https://rushjs.io/pages/advanced/config_files/
    // 'rush.json',

    // https://nx.dev/latest/react/getting-started/nx-setup
    // 'workspace.json',
    // 'nx.json'
  ]

  return ROOT_FILES.some(file => existsSync(join(root, file)))
}

/**
 * Search up for the nearest workspace root
 */
export async function searchForWorkspaceRoot(
  current: string,
  root = current,
): Promise<string> {
  if (hasRootFile(current))
    return current
  if (await hasWorkspacePackageJSON(current))
    return current

  const dir = dirname(current)
  // reach the fs root
  if (!dir || dir === current)
    return root

  return searchForWorkspaceRoot(dir, root)
}

function isPathInside(base: string, target: string): boolean {
  const rel = slash(relative(base, target))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/**
 * Determine whether the running `@slidev/cli` binary is installed globally
 * rather than inside the user's project or workspace. Checking against the
 * resolved project and workspace roots avoids misclassifying a local install
 * as global when the entry file lives in a nested directory (e.g. `decks/slides.md`).
 *
 * Exported for tests.
 */
export function detectIsInstalledGlobally(options: {
  userRoot: string
  userProjectRoot: string
  userWorkspaceRoot: string
  argv1?: string
  invocationNodeModules?: string
  isGlobalPkg?: boolean
}): boolean {
  const projectRoots = uniq([
    options.userRoot,
    options.userProjectRoot,
    options.userWorkspaceRoot,
  ])
  const canonicalInvNm = options.invocationNodeModules
    ? canonicalPath(options.invocationNodeModules)
    : undefined
  const canonicalArgv1 = options.argv1
    ? canonicalPath(options.argv1)
    : undefined

  // Local install: the CLI or its `node_modules` sits inside the user's project or workspace.
  if (canonicalInvNm && projectRoots.some(root => isPathInside(root, canonicalInvNm)))
    return false
  if (canonicalArgv1 && projectRoots.some(root => isPathInside(root, canonicalArgv1)))
    return false

  if (options.isGlobalPkg)
    return true

  // Outside the user's project/workspace: treat pnpm global `.pnpm/` paths or
  // external invocation `node_modules` (e.g. pnpm v11 isolated globals) as global.
  if (canonicalArgv1 && slash(canonicalArgv1).includes('/.pnpm/'))
    return true
  if (canonicalInvNm)
    return true

  return false
}

let rootsInfo: RootsInfo | null = null

export async function getRoots(entry?: string): Promise<RootsInfo> {
  const userRoot = entry
    ? dirname(canonicalPath(entry))
    : rootsInfo?.userRoot
  if (!userRoot)
    throw new Error('[slidev] Cannot find roots without entry')
  if (rootsInfo?.userRoot === userRoot)
    return rootsInfo

  const closestPkgRoot = canonicalPath(dirname(await findClosestPkgJsonPath(userRoot) || userRoot))
  const userWorkspaceRoot = canonicalPath(await searchForWorkspaceRoot(closestPkgRoot))
  isInstalledGlobally.value = detectIsInstalledGlobally({
    userRoot,
    userProjectRoot: closestPkgRoot,
    userWorkspaceRoot,
    argv1: process.argv[1],
    invocationNodeModules,
    isGlobalPkg: (await import('is-installed-globally')).default,
  })
  const clientRoot = await findPkgRoot('@slidev/client', cliRoot, true)
  const userPkgJson = await getUserPkgJson(closestPkgRoot)
  rootsInfo = {
    cliRoot,
    clientRoot,
    userRoot,
    userProjectRoot: closestPkgRoot,
    userPkgJson,
    userWorkspaceRoot,
  }
  return rootsInfo
}

export function resolveSourceFiles(
  roots: string[],
  subpath: string,
  extensions = ['.mjs', '.js', '.mts', '.ts'], // The same order as https://vite.dev/config/shared-options#resolve-extensions
) {
  const results: string[] = []
  for (const root of roots) {
    for (const ext of extensions) {
      const fullPath = join(root, subpath + ext)
      if (existsSync(fullPath)) {
        results.push(fullPath)
        break
      }
    }
  }
  return results
}
