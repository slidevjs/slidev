import type { ResolvedSlidevOptions, SlidevConfig, SlidevData } from '@slidev/types'
import type { LogLevel, ViteDevServer } from 'vite'
import type { Argv } from 'yargs'
import type { DeckIndexEntry } from './commands/buildIndex'
import fs from 'node:fs/promises'
import os from 'node:os'
import process from 'node:process'
import * as readline from 'node:readline'
import { blue, bold, cyan, cyanBright, dim, gray, green, red, underline, yellow } from 'ansis'
import path from 'pathe'
import yargs from 'yargs'
import { version } from '../package.json'

const RE_NODE_MODULES_OR_GIT = /node_modules|\.git/

let preparserInitialized = false
async function ensurePreparser() {
  if (preparserInitialized)
    return
  preparserInitialized = true
  const { default: setupPreparser } = await import('./setups/preparser')
  setupPreparser()
}

const CONFIG_RESTART_FIELDS: (keyof SlidevConfig)[] = [
  'addons',
  'drawings',
  'record',
  'monaco',
  'pwa',
  'math',
  'typst',
  'twoslash',
  'routerMode',
  'fonts',
  'css',
  'comark',
  'mdc',
  'editor',
  'theme',
  'seoMeta',
]

// Core Node setup stems watched under `setupRoots` (built-in addon setup stems are appended dynamically)
const CORE_SETUP_STEMS_CHANGE_RESTART = [
  'shiki',
  'preparser',
  'transformers',
  'unocss',
  'vite-plugins',
]
const SETUP_EXTENSIONS = ['ts', 'mts', 'js', 'mjs']

// Watched under `roots` only
const FILES_CHANGE_RESTART = [
  'uno.config.ts',
  'unocss.config.ts',
  'vite.config.{js,ts,mjs,mts}',
]

const cli = yargs(process.argv.slice(2))
  .scriptName('slidev')
  .usage('$0 [args]')
  .version(version)
  .strict()
  .showHelpOnFail(false)
  .alias('h', 'help')
  .alias('v', 'version')

cli.command(
  '* [entry]',
  'Start a local server for Slidev',
  args => commonOptions(args)
    .option('port', {
      alias: 'p',
      type: 'number',
      describe: 'port',
    })
    .option('open', {
      alias: 'o',
      default: false,
      type: 'boolean',
      describe: 'open in browser',
    })
    .option('remote', {
      type: 'string',
      describe: 'listen public host and enable remote control',
    })
    .option('tunnel', {
      default: false,
      type: 'boolean',
      describe: 'open a Cloudflare Quick Tunnel to make Slidev available on the internet',
    })
    .option('log', {
      default: 'warn',
      type: 'string',
      choices: ['error', 'warn', 'info', 'silent'],
      describe: 'log level',
    })
    .option('force', {
      alias: 'f',
      default: false,
      type: 'boolean',
      describe: 'force the optimizer to ignore the cache and re-bundle',
    })
    .option('bind', {
      type: 'string',
      default: '0.0.0.0',
      describe: 'specify which IP addresses the server should listen on in remote mode',
    })
    .option('base', {
      type: 'string',
      describe: 'base URL. Example: /demo/',
      default: '/',
    })
    .strict()
    .help(),
  async ({ entry, theme, port: userPort, open, log, remote, tunnel, force, bind, base }) => {
    const [
      ,
      { default: equal },
      { getPort },
      { createServer },
      { BUILTIN_ADDONS, detectBuiltinAddons },
      { getThemeMeta, resolveThemeRaw },
      { resolveOptions },
      { parser },
    ] = await Promise.all([
      ensurePreparser(),
      import('fast-deep-equal'),
      import('get-port-please'),
      import('./commands/serve'),
      import('./integrations/addons'),
      import('./integrations/themes'),
      import('./options'),
      import('./parser'),
    ])

    let server: ViteDevServer | undefined
    let port = 3030

    let lastRemoteUrl: string | undefined

    let restartTimer: ReturnType<typeof setTimeout> | undefined
    async function restartServer() {
      await server?.close()
      server = undefined
      clearTimeout(restartTimer)
      restartTimer = setTimeout(() => {
        console.log(yellow('\n  restarting...\n'))
        initServer()
      }, 500)
    }

    async function initServer() {
      const options = await resolveOptions({ entry, remote, theme, base }, 'dev')
      const host = remote !== undefined
        ? bind
        : 'localhost'
      port = userPort || await getPort({
        port: 3030,
        random: false,
        portRange: [3030, 4000],
        host,
      })
      server = (await createServer(
        options,
        {
          server: {
            port,
            strictPort: true,
            host,
            // @ts-expect-error Vite <= 4
            force,
            // Allow Cloudflare Quick Tunnel domains when tunneling is enabled
            ...(tunnel && remote != null
              ? {
                  allowedHosts: ['.trycloudflare.com'],
                }
              : {}),
          },
          optimizeDeps: {
            // Vite 5
            force,
          },
          logLevel: log as LogLevel,
          base,
        },
        {
          onRestart: () => restartServer(),
          async loadData(loadedSource) {
            const { data: oldData, entry } = options
            const loaded = await parser.load(options, entry, loadedSource, 'dev')

            const themeRaw = resolveThemeRaw(theme, loaded.headmatter)
            if (options.themeRaw !== themeRaw) {
              console.log(yellow('\n  restarting on theme change\n'))
              restartServer()
              return false
            }
            // Because themeRaw is not changed, we don't resolve it again
            const themeMeta = options.themeRoots[0]
              ? await getThemeMeta(themeRaw, options.themeRoots[0])
              : undefined
            const config = parser.resolveConfig(loaded.headmatter, themeMeta, entry)
            // Same as `resolveOptions`, otherwise `--theme` reads as a config change on every save
            config.theme = themeRaw
            const newData: SlidevData = {
              ...loaded,
              themeMeta,
              config,
            }

            if (CONFIG_RESTART_FIELDS.some(i => !equal(newData.config[i], oldData.config[i]))) {
              console.log(yellow('\n  restarting on config change\n'))
              restartServer()
              return false
            }

            const newBuiltinAddons = detectBuiltinAddons({
              config: newData.config,
              headmatter: newData.headmatter,
              features: newData.features,
              mode: 'dev',
              setupRoots: options.setupRoots ?? options.roots,
              userPkgJson: options.userPkgJson,
              slides: newData.slides,
            }).map(a => a.id)
            const prevBuiltinAddons = options.builtinAddons ?? []

            if (newBuiltinAddons.some(id => !prevBuiltinAddons.includes(id))) {
              console.log(yellow('\n  restarting on feature change\n'))
              restartServer()
              return false
            }

            return newData
          },
        },
      ))

      await server.listen()

      let tunnelUrl = ''
      if (tunnel) {
        if (remote != null)
          tunnelUrl = await openTunnel(port)
        else
          console.log(yellow('\n  --remote is required for tunneling, Cloudflare Quick Tunnel is not enabled.\n'))
      }

      let publicIp: string | undefined
      if (remote)
        publicIp = await resolvePublicIp()

      lastRemoteUrl = await printInfo(options, port, base, remote, tunnelUrl, publicIp)
      if (open)
        await openSlidevInBrowser()

      return options
    }

    async function openSlidevInBrowser() {
      const url = `http://localhost:${port}${base}`
      try {
        const { default: openBrowser } = await import('open')
        await openBrowser(url)
      }
      catch {
        console.log(yellow(`\n  Could not open the browser automatically. Please open ${url} in your browser.\n`))
      }
    }

    async function resolvePublicIp() {
      try {
        return await import('public-ip').then(r => r.publicIpv4())
      }
      catch {
        console.log(yellow('\n  Could not determine the public IP address.\n'))
      }
    }

    async function openTunnel(port: number) {
      const { startTunnel } = await import('untun')
      const tunnel = await startTunnel({
        port,
        acceptCloudflareNotice: true,
      })
      return await tunnel?.getURL() ?? ''
    }

    const SHORTCUTS = [
      {
        name: 'r',
        fullname: 'restart',
        action() {
          restartServer()
        },
      },
      {
        name: 'o',
        fullname: 'open',
        action() {
          openSlidevInBrowser()
        },
      },
      {
        name: 'e',
        fullname: 'edit',
        async action() {
          const editor = process.env.EDITOR || 'code'
          try {
            const { launchEditor } = await import('./editor')
            launchEditor(editor, entry, (error) => {
              console.error('Failed to execute shortcut edit', error)
            })
          }
          catch (error) {
            console.error('Failed to execute shortcut edit', error)
          }
        },
      },
      {
        name: 'q',
        fullname: 'quit',
        action() {
          try {
            server?.close()
          }
          finally {
            process.exit()
          }
        },
      },
      {
        name: 'c',
        fullname: 'qrcode',
        async action() {
          if (!lastRemoteUrl)
            return
          await import('uqr')
            .then(async (r) => {
              const code = r.renderUnicodeCompact(lastRemoteUrl!)
              console.log(`\n${dim('  QR Code for remote control: ')}\n  ${blue(lastRemoteUrl!)}\n`)
              console.log(code.split('\n').map(i => `  ${i}`).join('\n'))
              const publicIp = await import('public-ip').then(r => r.publicIpv4())
              if (publicIp)
                console.log(`\n${dim(' Public IP: ')}  ${blue(publicIp)}\n`)
            })
        },
      },
    ]

    function bindShortcut() {
      if (!process.stdin.isTTY)
        return
      process.stdin.resume()
      process.stdin.setEncoding('utf8')
      readline.emitKeypressEvents(process.stdin)
      if (process.stdin.isTTY)
        process.stdin.setRawMode(true)

      const onKeyPress = (str: string, key: { ctrl: boolean, name: string }) => {
        if (key.ctrl && key.name === 'c') {
          process.exit()
        }
        else {
          const [sh] = SHORTCUTS.filter(item => item.name === str)
          if (sh) {
            try {
              sh.action()
            }
            catch (err) {
              console.error(`Failed to execute shortcut ${sh.fullname}`, err)
            }
          }
        }
      }

      process.stdin.on('keypress', onKeyPress)
    }

    const { roots, setupRoots = roots } = await initServer()
    bindShortcut()

    // Start watcher to restart server on file changes
    const { watch } = await import('chokidar')
    const isWatchable = (root: string) => !root.includes('node_modules')
    const setupWatchFiles = Array.from(new Set([
      ...CORE_SETUP_STEMS_CHANGE_RESTART,
      ...BUILTIN_ADDONS.flatMap(a => a.setupFiles ?? []),
    ])).flatMap(stem => SETUP_EXTENSIONS.map(ext => `setup/${stem}.${ext}`))
    const watchGlobs = Array.from(new Set([
      ...roots
        .filter(isWatchable)
        .flatMap(root => FILES_CHANGE_RESTART.map(i => path.join(root, i))),
      ...setupRoots
        .filter(isWatchable)
        .flatMap(root => setupWatchFiles.map(i => path.join(root, i))),
    ]))
    const watcher = watch(watchGlobs, {
      ignored: ['node_modules', '.git'],
      ignoreInitial: true,
      ignorePermissionErrors: true,
    })
    watcher.on('unlink', (file) => {
      console.log(yellow(`\n  file ${file} removed, restarting...\n`))
      restartServer()
    })
    watcher.on('add', (file) => {
      console.log(yellow(`\n  file ${file} added, restarting...\n`))
      restartServer()
    })
    watcher.on('change', (file) => {
      console.log(yellow(`\n  file ${file} changed, restarting...\n`))
      restartServer()
    })
  },
)

cli.command(
  'build [entry..]',
  'Build hostable SPA',
  args => exportOptions(commonOptions(args))
    .option('out', {
      alias: 'o',
      type: 'string',
      default: 'dist',
      describe: 'output dir',
    })
    .option('base', {
      type: 'string',
      describe: 'output base. Example: /demo/',
    })
    .option('download', {
      alias: 'd',
      type: 'boolean',
      describe: 'allow download as PDF',
    })
    .option('without-notes', {
      type: 'boolean',
      describe: 'exclude speaker notes from the built output',
    })
    .option('router-mode', {
      type: 'string',
      choices: ['hash', 'history', 'memory'],
      describe: 'override routerMode in the built output (hash for subdirectory deploys like GitHub Pages; memory keeps the slide number out of the URL, for kiosk/follower decks)',
    })
    .option('index', {
      default: true,
      type: 'boolean',
      describe: 'generate an index.html listing all decks when building multiple entries',
    })
    .option('serve', {
      default: false,
      type: 'boolean',
      describe: 'preview the built output after building',
    })
    .strict()
    .help(),
  async (args) => {
    const { entry, theme, base, download, out, index, serve, 'without-notes': withoutNotes, 'router-mode': routerMode } = args
    if (args.format === 'html')
      throw new Error('[slidev] Use "slidev export --format html" for standalone HTML export')
    const entries = entry as unknown as string[]
    if (serve && entries.length > 1) {
      console.error(red('\n  "--serve" is not supported when building multiple entries.\n'))
      process.exit(1)
    }

    const [, { build }, { resolveDeckHref, writeIndexHtml }, { getSlideTitle, resolveDeckNames }, { resolveOptions }] = await Promise.all([
      ensurePreparser(),
      import('./commands/build'),
      import('./commands/buildIndex'),
      import('./commands/shared'),
      import('./options'),
    ])

    const decks: DeckIndexEntry[] = []
    let outRoot = ''
    let lastOutDir: string | undefined

    const deckNames = entries.length > 1
      ? resolveDeckNames(entries)
      : []

    for (const [i, entryFile] of entries.entries()) {
      const deckName = deckNames[i]
      const deckBase = deckName && base && base !== './'
        ? `${base.endsWith('/')
          ? base
          : `${base}/`}${encodeURIComponent(deckName)}/`
        : base

      const options = await resolveOptions({
        entry: entryFile,
        theme,
        download,
        base: deckBase,
        withoutNotes,
        routerMode: routerMode as 'hash' | 'history' | 'memory' | undefined,
      }, 'build')

      // Resolve relative output paths from the first deck for the entire site.
      outRoot ||= options.userRoot
      const targetOutDir = deckName
        ? path.resolve(outRoot, out, deckName)
        : out

      await printInfo(options)
      await build(
        options,
        {
          base: deckBase,
          build: {
            outDir: targetOutDir,
          },
        },
        { ...args, entry: entryFile },
        outRoot,
      )
      lastOutDir = path.resolve(options.userRoot, targetOutDir)

      if (deckName && index) {
        const slideTitle = getSlideTitle(options.data).trim()
        const title = (!options.data.headmatter.title && slideTitle === 'Slidev')
          ? deckName
          : slideTitle || deckName
        decks.push({
          name: deckName,
          title,
          href: resolveDeckHref(deckName, deckBase),
        })
      }
    }

    if (decks.length > 1)
      await writeIndexHtml(path.resolve(outRoot, out), decks)

    if (serve && lastOutDir) {
      const { startPreview } = await import('./commands/preview')
      await startPreview({
        outDir: lastOutDir,
        base,
      })
    }
  },
)

cli.command(
  'preview [entry]',
  'Preview the built slides locally',
  args => args
    .positional('entry', {
      default: 'slides.md',
      type: 'string',
      describe: 'path to the slides markdown entry',
    })
    .option('out', {
      type: 'string',
      default: 'dist',
      describe: 'output dir',
    })
    .option('base', {
      type: 'string',
      describe: 'base URL. Example: /demo/',
    })
    .option('port', {
      alias: 'p',
      type: 'number',
      describe: 'port',
    })
    .option('open', {
      alias: 'o',
      default: false,
      type: 'boolean',
      describe: 'open in browser',
    })
    .option('remote', {
      default: false,
      type: 'boolean',
      describe: 'listen on public host (0.0.0.0)',
    })
    .strict()
    .help(),
  async ({ entry, out, base, port, open, remote }) => {
    const { startPreview } = await import('./commands/preview')
    const userRoot = path.dirname(path.resolve(entry))
    const outDir = path.resolve(userRoot, out)
    try {
      await startPreview({ outDir, base, port, open, remote })
    }
    catch (err) {
      console.error(red(`\n  ${err instanceof Error
        ? err.message
        : String(err)}\n`))
      process.exit(1)
    }
  },
)

cli.command(
  'format [entry..]',
  'Format the markdown file',
  args => commonOptions(args)
    .strict()
    .help(),
  async ({ entry }) => {
    const { parser } = await import('./parser')
    for (const entryFile of entry as unknown as string[]) {
      const md = await parser.parse(await fs.readFile(entryFile, 'utf-8'), entryFile)
      parser.prettify(md)
      await parser.save(md)
    }
  },
)

cli.command(
  'mcp [entry]',
  'Start an MCP (Model Context Protocol) server over stdio for AI agents to inspect and edit the slides',
  args => commonOptions(args)
    .strict()
    .help(),
  async ({ entry }) => {
    const { ensureOptionalDependency, getRoots, resolveEntry } = await import('./resolver')
    const resolvedEntry = await resolveEntry(entry)
    const { userRoot, userProjectRoot } = await getRoots(resolvedEntry)
    const { startMcpStdioServer } = await ensureOptionalDependency<typeof import('@slidev/mcp')>(
      '@slidev/mcp',
      'Slidev MCP server',
      {
        cwd: userProjectRoot ?? userRoot,
        // In stdio mode stdout carries JSON-RPC frames, so only prompt when both stdin and stdout are TTYs.
        isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY),
      },
    )
    await startMcpStdioServer({
      entry: resolvedEntry,
      userRoot,
      userProjectRoot,
      version,
    })
  },
)

cli.command(
  'migrate [entry..]',
  'Scan slides and project config to install required v54 optional packages',
  args => args
    .positional('entry', {
      default: 'slides.md',
      type: 'string',
      describe: 'path to the slides markdown entry',
    })
    .option('dry-run', {
      default: false,
      type: 'boolean',
      describe: 'report missing optional packages without installing',
    })
    .option('yes', {
      alias: 'y',
      default: false,
      type: 'boolean',
      describe: 'install missing packages without interactive confirmation',
    })
    .option('dev', {
      default: true,
      type: 'boolean',
      describe: 'install missing packages as devDependencies (use --no-dev for dependencies)',
    })
    .strict()
    .help(),
  async ({ entry, 'dry-run': dryRun, yes, dev }) => {
    const [, { runMigrate }] = await Promise.all([
      ensurePreparser(),
      import('./commands/migrate'),
    ])
    try {
      await runMigrate({
        entries: entry as unknown as string[],
        dryRun,
        yes,
        dev,
      })
    }
    catch (err) {
      console.error(red(`\n  ${err instanceof Error
        ? err.message
        : String(err)}\n`))
      process.exit(1)
    }
  },
)

cli.command(
  'theme [subcommand]',
  'Theme related operations',
  (command) => {
    return command
      .command(
        'eject',
        'Eject current theme into local file system',
        args => commonOptions(args)
          .option('dir', {
            type: 'string',
            default: 'theme',
          }),
        async ({ entry: entryRaw, dir, theme: themeInput }) => {
          const [
            ,
            { resolveTheme, resolveThemeRaw },
            { resolveOptions },
            { parser },
            { resolveEntry },
            { updateFrontmatterPatch },
          ] = await Promise.all([
            ensurePreparser(),
            import('./integrations/themes'),
            import('./options'),
            import('./parser'),
            import('./resolver'),
            import('./utils'),
          ])
          const entry = await resolveEntry(entryRaw)
          const options = await resolveOptions({ entry }, 'dev')
          const data = await parser.load(options, entry)
          const themeRaw = resolveThemeRaw(themeInput, data.headmatter)
          if (themeRaw === 'none') {
            console.error('Cannot eject theme "none"')
            process.exit(1)
          }
          if ('/.'.includes(themeRaw[0]) || (themeRaw[0] !== '@' && themeRaw.includes('/'))) {
            console.error('Theme is already ejected')
            process.exit(1)
          }
          const [name, root] = (await resolveTheme(themeRaw, entry)) as [string, string]

          await fs.mkdir(path.resolve(dir), { recursive: true })
          await fs.cp(
            root,
            path.resolve(dir),
            {
              recursive: true,
              filter: i => !RE_NODE_MODULES_OR_GIT.test(path.relative(root, i)),
            },
          )

          const dirPath = `./${dir}`
          const firstSlide = data.entry.slides[0]
          updateFrontmatterPatch(firstSlide, { theme: dirPath })
          parser.prettifySlide(firstSlide)
          await parser.save(data.entry)

          console.log(`Theme "${name}" ejected successfully to "${dirPath}"`)
        },
      )
  },
  () => {
    cli.showHelp()
    process.exit(1)
  },
)

cli.command(
  'export [entry..]',
  'Export slides to PDF or other formats',
  args => exportOptions(commonOptions(args))
    .strict()
    .help(),
  async (args) => {
    const { entry, theme } = args
    const [, { resolveDeckNames }, { resolveOptions }] = await Promise.all([
      ensurePreparser(),
      import('./commands/shared'),
      import('./options'),
    ])

    const entries = entry as unknown as string[]
    const deckNames = entries.length > 1
      ? resolveDeckNames(entries)
      : []
    let warned = false
    let candidatePort: number | undefined

    for (const [i, entryFile] of entries.entries()) {
      const getOutFilename = ({ data }: ResolvedSlidevOptions) => deckNames[i]
        ? data.config.exportFilename || `${deckNames[i]}-export`
        : undefined
      const options = args.format === 'html'
        ? undefined
        : await resolveOptions({ entry: entryFile, theme }, 'export')
      const format = args.format || options?.data.config.export.format || 'pdf'

      if (format === 'html') {
        if (entries.length > 1 && args.output)
          throw new Error('[slidev] --output cannot name one HTML file for multiple entries')
        const { exportHtml } = await import('./commands/html')
        const buildOptions = await resolveOptions({
          entry: entryFile,
          theme,
          base: './',
          singleFile: true,
          dark: args.dark,
        }, 'build')
        await printInfo(buildOptions)
        const result = await exportHtml(buildOptions, { ...args, entry: entryFile, output: args.output || getOutFilename(buildOptions) })
        console.log(`${green('  ✓ ')}${dim('exported to ')}${result}\n`)
        continue
      }

      const [{ ensureOptionalDependency }, { getPort }, { createServer }] = await Promise.all([
        import('./resolver'),
        import('get-port-please'),
        import('./commands/serve'),
      ])
      const { exportSlides, getExportOptions } = await ensureOptionalDependency<typeof import('@slidev/export')>(
        '@slidev/export',
        'Slidev export',
        { cwd: options!.userProjectRoot ?? options!.userRoot },
      )
      candidatePort ??= await getPort(12445)

      if (options!.data.config.browserExporter !== false && !warned) {
        warned = true
        console.log(cyanBright('[Slidev] Try the new browser exporter!'))
        console.log(
          cyanBright('You can use the browser exporter instead by starting the dev server as normal and visit'),
          `${blue('localhost:')}${dim('<port>')}${blue('/export')}\n`,
        )
      }

      let server: ViteDevServer | undefined
      try {
        server = await createServer(
          options!,
          {
            server: { port: candidatePort },
            clearScreen: false,
          },
        )
        await server.listen(candidatePort)
        const port = getViteServerPort(server)
        await printInfo(options!)
        const result = await exportSlides({
          port,
          ...getExportOptions({ ...args, entry: entryFile }, options!, getOutFilename(options!)),
        })
        console.log(`${green('  ✓ ')}${dim('exported to ')}${result}\n`)
      }
      finally {
        await server?.close()
      }
    }

    process.exit(0)
  },
)

cli.command(
  'export-notes [entry..]',
  'Export slide notes to PDF',
  args => commonOptions(args)
    .option('output', {
      type: 'string',
      describe: 'path to the output',
    })
    .option('timeout', {
      default: 30000,
      type: 'number',
      describe: 'timeout for rendering the print page',
    })
    .option('wait', {
      default: 0,
      type: 'number',
      describe: 'wait for the specified ms before exporting',
    })
    .option('tagged', {
      default: true,
      type: 'boolean',
      describe: 'generate tagged (accessible) PDF (use --no-tagged to disable)',
    })
    .strict()
    .help(),
  async ({
    entry,
    theme,
    output,
    timeout,
    wait,
    tagged,
  }) => {
    const [
      ,
      { ensureOptionalDependency },
      { getPort },
      { createServer },
      { resolveDeckNames },
      { resolveOptions },
    ] = await Promise.all([
      ensurePreparser(),
      import('./resolver'),
      import('get-port-please'),
      import('./commands/serve'),
      import('./commands/shared'),
      import('./options'),
    ])
    const candidatePort = await getPort(12445)
    const entries = entry as unknown as string[]
    const deckNames = resolveDeckNames(entries)

    for (const [i, entryFile] of entries.entries()) {
      const options = await resolveOptions({ entry: entryFile, theme }, 'export')
      const { exportNotes } = await ensureOptionalDependency<typeof import('@slidev/export')>(
        '@slidev/export',
        'Slidev export-notes',
        { cwd: options.userProjectRoot ?? options.userRoot },
      )
      let server: ViteDevServer | undefined
      try {
        server = await createServer(
          options,
          {
            server: { port: candidatePort },
            clearScreen: false,
          },
        )
        await server.listen(candidatePort)
        const port = getViteServerPort(server)

        await printInfo(options)

        const result = await exportNotes({
          port,
          base: server.config.base,
          routerMode: options.data.config.routerMode,
          output: output || (options.data.config.exportFilename
            ? `${options.data.config.exportFilename}-notes`
            : `${deckNames[i]}-export-notes`),
          timeout,
          wait,
          tagged,
          userRoot: options.userRoot,
          userWorkspaceRoot: options.userWorkspaceRoot,
        })
        console.log(`${green('  ✓ ')}${dim('exported to ')}${result}\n`)
      }
      finally {
        await server?.close()
      }
    }

    process.exit(0)
  },
)

cli
  .help()
  .parse()

function getViteServerPort(server: ViteDevServer): number {
  const address = server.httpServer?.address()
  if (address && typeof address === 'object')
    return address.port
  throw new Error('Failed to get Vite server port')
}

function commonOptions(args: Argv<object>) {
  return args
    .positional('entry', {
      default: 'slides.md',
      type: 'string',
      describe: 'path to the slides markdown entry',
    })
    .option('theme', {
      alias: 't',
      type: 'string',
      describe: 'override theme',
    })
}

function exportOptions<T>(args: Argv<T>) {
  return args
    .option('output', {
      type: 'string',
      describe: 'path to the output',
    })
    .option('format', {
      type: 'string',
      choices: [
        'pdf',
        'png',
        'pptx',
        'pptx-editable',
        'md',
        'html',
      ],
      describe: 'output format',
    })
    .option('timeout', {
      type: 'number',
      describe: 'timeout for rendering the print page',
    })
    .option('wait', {
      type: 'number',
      describe: 'wait for the specified ms before exporting',
    })
    .option('wait-until', {
      type: 'string',
      choices: [
        'networkidle',
        'load',
        'domcontentloaded',
        'none',
      ],
      describe: 'wait until the specified event before exporting each slide',
    })
    .option('range', {
      type: 'string',
      describe: 'page ranges to export, for example "1,4-5,6"',
    })
    .option('dark', {
      type: 'boolean',
      describe: 'export as dark theme',
    })
    .option('with-clicks', {
      alias: 'c',
      type: 'boolean',
      describe: 'export pages for every clicks',
    })
    .option('executable-path', {
      type: 'string',
      describe: 'executable to override playwright bundled browser',
    })
    .option('with-toc', {
      type: 'boolean',
      describe: 'export pages with outline',
    })
    .option('per-slide', {
      type: 'boolean',
      describe: 'render slides slide by slide. Works better with global components, but PDF exports lose cross-slide links and accessibility tags',
    })
    .option('scale', {
      type: 'number',
      describe: 'scale factor for image export',
    })
    .option('omit-background', {
      type: 'boolean',
      describe: 'export png pages without the default browser background',
    })
    .option('tagged', {
      type: 'boolean',
      describe: 'generate tagged (accessible) PDF (use --no-tagged to disable)',
    })
}

async function printInfo(
  options: ResolvedSlidevOptions,
  port?: number,
  base?: string,
  remote?: string,
  tunnelUrl?: string,
  publicIp?: string,
) {
  if (base && (!base.startsWith('/') || !base.endsWith('/'))) {
    console.error('Base URL must start and end with a slash "/"')
    process.exit(1)
  }

  const [{ verifyConfig }, { isInstalledGlobally }] = await Promise.all([
    import('@slidev/parser'),
    import('./resolver'),
  ])

  console.log()
  console.log()
  console.log(`  ${cyan('●') + blue('■') + yellow('▲')}`)
  console.log(`${bold('  Slidev')}  ${blue(`v${version}`)} ${isInstalledGlobally.value
    ? yellow('(global)')
    : ''}`)
  console.log()

  verifyConfig(options.data.config, options.data.themeMeta, v => console.warn(yellow(`  ! ${v}`)))

  console.log(dim('  theme       ') + (options.theme
    ? green(options.theme)
    : gray('none')))
  console.log(dim('  css engine  ') + blue('unocss'))
  console.log(dim('  entry       ') + dim(path.normalize(path.dirname(options.entry)) + path.sep) + path.basename(options.entry))

  if (port) {
    const baseText = base?.slice(0, -1) || ''
    const portAndBase = port + baseText
    const baseUrl = `http://localhost:${bold(portAndBase)}`
    const query = remote
      ? `?password=${remote}`
      : ''
    const presenterPath = `${options.data.config.routerMode === 'hash'
      ? '/#/'
      : '/'}presenter/${query}`
    const entryPath = `${options.data.config.routerMode === 'hash'
      ? '/#/'
      : '/'}entry${query}/`
    const overviewPath = `${options.data.config.routerMode === 'hash'
      ? '/#/'
      : '/'}overview${query}/`
    console.log()
    console.log(`${dim('  public slide show ')}  > ${cyan(`${baseUrl}/`)}`)
    if (query)
      console.log(`${dim('  private slide show ')} > ${cyan(`${baseUrl}/${query}`)}`)
    if (options.utils.define.__SLIDEV_FEATURE_PRESENTER__ === 'true')
      console.log(`${dim('  presenter mode ')}     > ${blue(`${baseUrl}${presenterPath}`)}`)
    console.log(`${dim('  slides overview ')}    > ${blue(`${baseUrl}${overviewPath}`)}`)
    if (options.utils.define.__SLIDEV_FEATURE_BROWSER_EXPORTER__ === 'true')
      console.log(`${dim('  export slides')}       > ${blue(`${baseUrl}/export/`)}`)
    if (options.mode === 'dev' && options.data.config.mcp !== false)
      console.log(`${dim('  mcp server    ')}     > ${blue(`http://localhost:${bold(port)}/__mcp`)}`)
    let lastRemoteUrl = ''

    if (remote !== undefined) {
      Object.values(os.networkInterfaces())
        .forEach(v => (v || [])
          .filter(details => String(details.family).endsWith('4') && !details.address.includes('127.0.0.1'))
          .forEach(({ address }) => {
            lastRemoteUrl = `http://${address}:${portAndBase}${entryPath}`
            console.log(`${dim('  remote control ')}     > ${blue(lastRemoteUrl)}`)
          }))

      if (publicIp) {
        lastRemoteUrl = `http://${publicIp}:${portAndBase}${entryPath}`
        console.log(`${dim('  remote control ')}     > ${blue(lastRemoteUrl)}`)
      }

      if (tunnelUrl) {
        lastRemoteUrl = `${tunnelUrl}${baseText}${entryPath}`
        console.log(`${dim('  remote via tunnel')}   > ${yellow(lastRemoteUrl)}`)
      }
    }
    else {
      console.log(`${dim('  remote control ')}     > ${dim('pass --remote to enable')}`)
    }

    console.log()
    console.log(`${dim('  shortcuts ')}          > ${underline('r')}${dim('estart | ')}${underline('o')}${dim('pen | ')}${underline('e')}${dim('dit | ')}${underline('q')}${dim('uit')}${lastRemoteUrl
      ? ` | ${dim('qr')}${underline('c')}${dim('ode')}`
      : ''}`)

    return lastRemoteUrl
  }
}
