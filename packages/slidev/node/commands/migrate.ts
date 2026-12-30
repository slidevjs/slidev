import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import process from 'node:process'
import { uniq } from '@antfu/utils'
import { blue, bold, cyan, dim, green, yellow } from 'ansis'
import fg from 'fast-glob'
import { dirname, relative, resolve } from 'pathe'
import prompts from 'prompts'
import { findClosestPkgJsonPath, findDepPkgJsonPath } from 'vitefu'
import { detectBuiltinAddons } from '../integrations/addons'
import { parser } from '../parser'
import {
  canonicalPath,
  findOptionalPkgRoot,
  getOptionalInstallCommand,
  installOptionalPackage,
  isInstalledGlobally,
  searchForWorkspaceRoot,
} from '../resolver'

const RE_PATH_SEPARATOR = /[/\\]/
const RE_PHOSPHOR_ICON = /\bi-ph[:-]|<(?:ph-|Ph[A-Z])/
const RE_SLIDEV_EXPORT_NOTES = /\bslidev\s+export-notes\b/
const RE_SLIDEV_EXPORT = /\bslidev\s+export\b/
const RE_SLIDEV_BUILD = /\bslidev\s+build\b/
const RE_FORMAT_HTML = /--format(?:=|\s+)['"]?html['"]?(?:\s|$)/
const RE_DOWNLOAD_FLAG = /(?:^|\s)--download(?:\s|$|=(?!false\b)(?!0\b))/
const RE_DOWNLOAD_DISABLED = /(?:^|\s)(?:--no-download|--download(?:=|\s+)(?:false|0))(?:\s|$)/
const RE_SLIDEV_MCP = /\bslidev\s+mcp\b/
const RE_MCP_FLAG = /--mcp\b/
const RE_INSPECT_FLAG = /--inspect\b/
const RE_SHELL_SEGMENT_SPLIT = /&&|\|\||[;|\r\n]+/

const ICON_SCAN_GLOBS = [
  '*.vue', // global layers, e.g. `global-bottom.vue`
  'components/**/*.{vue,ts,tsx,js,jsx,html}',
  'layouts/**/*.{vue,ts,tsx,js,jsx,html}',
  'uno.config.{ts,mts,js,mjs}',
  'unocss.config.{ts,mts,js,mjs}',
  'setup/unocss.{ts,mts,js,mjs}',
]

export interface MigrateFinding {
  packageName: string
  reasons: string[]
  installed: boolean
}

export interface MigrateAdvisory {
  packageName: string
  message: string
}

export interface MigrateScanResult {
  projectRoot: string
  entries: string[]
  findings: MigrateFinding[]
  missing: MigrateFinding[]
  advisories: MigrateAdvisory[]
  installCommand?: string
}

export interface MigrateOptions {
  entries: string[]
  dryRun?: boolean
  yes?: boolean
  dev?: boolean
}

export interface MigrateHooks {
  isTTY?: boolean
  prompt?: (message: string) => Promise<boolean>
  install?: (packages: string[], cwd: string, dev: boolean) => Promise<void>
  getCommand?: (packages: string[], cwd: string, dev: boolean) => Promise<string>
  checkInstalled?: (
    packageName: string,
    searchRoots: string[],
    userPkgJson?: Record<string, any>,
  ) => Promise<boolean>
  log?: (message: string) => void
}

function resolveExistingEntry(entryRaw: string): string {
  let candidate = entryRaw
  if (!existsSync(candidate) && !candidate.endsWith('.md') && !RE_PATH_SEPARATOR.test(candidate))
    candidate += '.md'
  const resolved = resolve(candidate)
  if (!existsSync(resolved))
    throw new Error(`[slidev] Entry file "${resolved}" does not exist.`)
  return canonicalPath(resolved)
}

async function defaultCheckInstalled(
  packageName: string,
  searchRoots: string[],
  userPkgJson?: Record<string, any>,
): Promise<boolean> {
  if (
    userPkgJson?.dependencies?.[packageName]
    || userPkgJson?.devDependencies?.[packageName]
    || userPkgJson?.optionalDependencies?.[packageName]
  ) {
    return true
  }

  if (isInstalledGlobally.value)
    return Boolean(await findOptionalPkgRoot(packageName, searchRoots))

  for (const root of searchRoots) {
    if (await findDepPkgJsonPath(packageName, root))
      return true
  }
  return false
}

export async function scanMigration(
  rawEntries: string[],
  options: { dev?: boolean } = {},
  hooks: MigrateHooks = {},
): Promise<MigrateScanResult> {
  const entries = (rawEntries.length
    ? rawEntries
    : ['slides.md']).map(resolveExistingEntry)

  // Resolve the closest package.json root for every entry before scanning or installing.
  // Reject entries belonging to different package roots so we never install one project's
  // dependencies into another project's package.json.
  const entryMeta = await Promise.all(entries.map(async (entry) => {
    const userRoot = dirname(entry)
    const pkgPath = await findClosestPkgJsonPath(userRoot)
    const pkgRoot = canonicalPath(pkgPath
      ? dirname(pkgPath)
      : userRoot)
    return { entry, userRoot, pkgPath, pkgRoot }
  }))
  const distinctPkgRoots = uniq(entryMeta.map(m => m.pkgRoot))
  if (distinctPkgRoots.length > 1) {
    const details = entryMeta.map(m => `  - ${m.entry} (package root: ${m.pkgRoot})`).join('\n')
    throw new Error(
      `[slidev] Cannot migrate entries from different package roots in one command:\n${details}\nRun \`slidev migrate\` separately in each project.`,
    )
  }

  const closestPkgPath = entryMeta[0].pkgPath
  const projectRoot = entryMeta[0].pkgRoot
  const userWorkspaceRoot = canonicalPath(await searchForWorkspaceRoot(projectRoot))
  const userPkgJson: Record<string, any> = closestPkgPath
    ? JSON.parse(await fs.readFile(closestPkgPath, 'utf-8').catch(() => '{}'))
    : {}
  const entryRoots = new Set<string>([projectRoot])

  const reasonsByPkg = new Map<string, Set<string>>()
  const advisoriesByPkg = new Map<string, string>()

  function addReason(packageName: string, reason: string) {
    let set = reasonsByPkg.get(packageName)
    if (!set) {
      set = new Set()
      reasonsByPkg.set(packageName, set)
    }
    set.add(reason)
  }

  // 1. Inspect every entry deck (including imported `src:` slides across the workspace)
  for (const { entry, userRoot } of entryMeta) {
    entryRoots.add(userRoot)
    const entryLabel = relative(projectRoot, entry) || entry
    const setupRoots = uniq([projectRoot, userRoot])

    const loaded = await parser.load(
      {
        userRoot,
        roots: [userRoot],
        setupRoots,
        allowedRoots: uniq([userWorkspaceRoot, projectRoot, userRoot]),
      },
      entry,
    )
    const config = parser.resolveConfig(loaded.headmatter, undefined, entry)

    // Detect optional built-in addons across both 'dev' and 'build' modes so
    // mode-scoped config like `monaco: 'dev'` or `twoslash: 'build'` is captured.
    const seenAddons = new Set<string>()
    for (const mode of ['dev', 'build'] as const) {
      const ctx = {
        config,
        headmatter: loaded.headmatter,
        features: loaded.features,
        mode,
        setupRoots,
        userPkgJson,
        slides: loaded.slides,
      }
      for (const addon of detectBuiltinAddons(ctx)) {
        if (!addon.optional || seenAddons.has(addon.id))
          continue
        seenAddons.add(addon.id)
        const purpose = typeof addon.purpose === 'function'
          ? addon.purpose(ctx)
          : (addon.purpose ?? `The "${addon.id}" addon`)
        addReason(addon.packageName, `${entryLabel}: ${purpose}`)

        if (addon.id === 'vueuse-motion') {
          advisoriesByPkg.set(
            addon.packageName,
            '`@vueuse/motion` is soft-deprecated and no longer actively maintained. Consider migrating `v-motion` to `v-anime` (`@slidev/addon-anime`) for new slides — see https://sli.dev/guide/migration-v54.',
          )
        }
        if (addon.id === 'comark' && (loaded.headmatter.comark === true || config.comark === true)) {
          advisoriesByPkg.set(
            addon.packageName,
            'Older Slidev starter templates included `comark: true` in headmatter by default. If your slides do not use Comark/MDC syntax, remove `comark: true` instead of installing `@slidev/addon-comark`.',
          )
        }
      }
    }

    // Export features configured in headmatter
    if ([true, 'true', 'auto'].includes(config.download as any))
      addReason('@slidev/export', `${entryLabel}: headmatter "download" option`)
    if (config.seoMeta?.ogImage === 'auto')
      addReason('@slidev/export', `${entryLabel}: headmatter "seoMeta.ogImage: auto"`)
    const rawBrowserExporter = loaded.headmatter.browserExporter
      ?? (loaded.headmatter.config as Record<string, unknown> | undefined)?.browserExporter
    if (rawBrowserExporter === true || rawBrowserExporter === 'build')
      addReason('pptxgenjs', `${entryLabel}: explicit "browserExporter" option (for browser PPTX export)`)

    // Phosphor icons in slide markdown
    if (loaded.slides.some(s => RE_PHOSPHOR_ICON.test(s.source?.raw ?? s.content ?? '')))
      addReason('@iconify-json/ph', `${entryLabel}: Phosphor icon usage (i-ph:* / <ph-*>)`)
  }

  // 2. Inspect package.json scripts (evaluating each chained shell invocation separately)
  const scripts = userPkgJson?.scripts as Record<string, unknown> | undefined
  if (scripts && typeof scripts === 'object') {
    for (const [name, rawCmd] of Object.entries(scripts)) {
      if (typeof rawCmd !== 'string')
        continue
      for (const segment of rawCmd.split(RE_SHELL_SEGMENT_SPLIT)) {
        const cmd = segment.trim()
        if (!cmd)
          continue
        if (RE_SLIDEV_EXPORT_NOTES.test(cmd)) {
          addReason('@slidev/export', `package.json script "${name}"`)
        }
        else if (RE_SLIDEV_EXPORT.test(cmd) && !RE_FORMAT_HTML.test(cmd)) {
          addReason('@slidev/export', `package.json script "${name}"`)
        }
        else if (RE_SLIDEV_BUILD.test(cmd) && RE_DOWNLOAD_FLAG.test(cmd) && !RE_DOWNLOAD_DISABLED.test(cmd)) {
          addReason('@slidev/export', `package.json script "${name}"`)
        }
        if (RE_SLIDEV_MCP.test(cmd) || RE_MCP_FLAG.test(cmd))
          addReason('@slidev/mcp', `package.json script "${name}"`)
        if (RE_INSPECT_FLAG.test(cmd)) {
          advisoriesByPkg.set(
            '--inspect',
            `package.json script "${name}" uses \`--inspect\`, which was removed in v54. Configure Vite DevTools (\`@vitejs/devtools\`) or \`vite-plugin-inspect\` directly in \`vite.config.ts\` instead — see https://sli.dev/guide/migration-v54.`,
          )
        }
      }
    }
  }

  // 3. Scan global layers / local components / layouts / UnoCSS config for Phosphor icons
  // (JSX/TSX files and `<script lang="jsx|tsx">` are detected via `detectBuiltinAddons` above.)
  const scanRoots = [...entryRoots]
  for (const root of scanRoots) {
    const iconCandidateFiles = await fg(ICON_SCAN_GLOBS, {
      cwd: root,
      ignore: ['**/node_modules/**', '**/dist/**'],
      suppressErrors: true,
    })
    for (const file of iconCandidateFiles) {
      const fullPath = resolve(root, file)
      try {
        const content = await fs.readFile(fullPath, 'utf-8')
        if (RE_PHOSPHOR_ICON.test(content))
          addReason('@iconify-json/ph', `Phosphor icon usage (${relative(projectRoot, fullPath) || file})`)
      }
      catch { }
    }
  }

  // 4. Filter against already-installed packages
  const checkInstalled = hooks.checkInstalled ?? defaultCheckInstalled
  const findings: MigrateFinding[] = []
  for (const [packageName, reasons] of [
    ...reasonsByPkg.entries(),
  ].sort(([a], [b]) => a.localeCompare(b))) {
    const installed = await checkInstalled(packageName, scanRoots, userPkgJson)
    findings.push({
      packageName,
      reasons: [...reasons],
      installed,
    })
  }

  const missing = findings.filter(f => !f.installed)
  const dev = options.dev ?? true
  const getCommand = hooks.getCommand ?? ((pkgs, cwd, isDev) => getOptionalInstallCommand(pkgs, cwd, isDev))
  const installCommand = missing.length
    ? await getCommand(missing.map(f => f.packageName), projectRoot, dev)
    : undefined

  const advisories: MigrateAdvisory[] = [
    ...advisoriesByPkg.entries(),
  ].map(([packageName, message]) => ({
    packageName,
    message,
  }))

  return {
    projectRoot,
    entries,
    findings,
    missing,
    advisories,
    installCommand,
  }
}

export async function runMigrate(
  options: MigrateOptions,
  hooks: MigrateHooks = {},
): Promise<MigrateScanResult> {
  // eslint-disable-next-line no-console
  const log = hooks.log ?? (msg => console.log(msg))
  const dev = options.dev ?? true
  const result = await scanMigration(options.entries, { dev }, hooks)

  if (!result.findings.length) {
    log(green('\n  ✓ No optional v54 packages are required by this project.\n'))
    printAdvisories(result.advisories, log)
    return result
  }

  if (!result.missing.length) {
    log(green('\n  ✓ All detected optional packages are already installed!\n'))
    printAdvisories(result.advisories, log)
    return result
  }

  const pkgWord = result.missing.length > 1
    ? 'packages'
    : 'package'

  log(`\n${bold('  Slidev v54 Migration')}\n`)
  log(`  Found ${yellow(String(result.missing.length))} missing optional ${pkgWord}:\n`)

  for (const item of result.missing) {
    log(`  ${cyan('•')} ${bold(item.packageName)}`)
    for (const reason of item.reasons)
      log(`      ${dim(reason)}`)
  }

  printAdvisories(result.advisories, log)

  log(`\n  Install command:\n    ${blue(result.installCommand!)}\n`)

  if (options.dryRun) {
    log(dim('  Dry run — no packages were installed.\n'))
    return result
  }

  const isTTY = hooks.isTTY ?? Boolean(process.stdin.isTTY)
  if (!options.yes) {
    if (!isTTY) {
      log(dim('  Non-interactive terminal — run the command above or re-run with `--yes` to install.\n'))
      return result
    }
    const promptMsg = `Install ${result.missing.length} missing optional ${pkgWord} now?`
    const confirmed = hooks.prompt
      ? await hooks.prompt(promptMsg)
      : Boolean((await prompts({
          name: 'confirm',
          type: 'confirm',
          initial: 'Y',
          message: promptMsg,
        })).confirm)
    if (!confirmed) {
      log(dim('  Skipped installation.\n'))
      return result
    }
  }

  const packages = result.missing.map(f => f.packageName)
  if (hooks.install)
    await hooks.install(packages, result.projectRoot, dev)
  else
    await installOptionalPackage(packages, result.projectRoot, dev)

  log(green(`\n  ✓ Installed ${packages.length} optional ${pkgWord}.\n`))
  return result
}

function printAdvisories(advisories: MigrateAdvisory[], log: (msg: string) => void) {
  if (!advisories.length)
    return
  log('')
  for (const advisory of advisories)
    log(`  ${yellow('!')} ${advisory.message}`)
}
