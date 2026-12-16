import type { ResolvedSlidevOptions, SlidevPluginOptions } from '@slidev/types'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'pathe'
import { build } from 'vite'
import { expect, it, onTestFinished } from 'vitest'
import { createStaticCopyPlugin } from './staticCopy'

async function buildDeck(options: SlidevPluginOptions = {}) {
  // Match Vite's resolved root even when Windows supplies an 8.3 temp path.
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'slidev-copy-')))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const theme = join(root, 'my-theme')
  const addon = join(root, 'my-addon[1]')
  function write(path: string, content: string) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }

  write(join(root, 'index.html'), '<h1>Deck</h1>')
  write(join(root, 'public/icons/deck.svg'), 'deck')
  write(join(theme, 'public/logo.svg'), 'theme')
  write(join(theme, 'public/icons/shared.svg'), 'theme')
  write(join(addon, 'public/icons/shared.svg'), 'addon')
  write(join(addon, 'public/icons/addon.svg'), 'addon')

  const plugin = await createStaticCopyPlugin({
    themeRoots: [theme],
    addonRoots: [addon],
  } as ResolvedSlidevOptions, options)
  await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [plugin],
  })
  return join(root, 'dist')
}

it('copies theme and addon assets relative to each public directory in target order', async () => {
  const dist = await buildDeck()
  expect(readFileSync(join(dist, 'theme/logo.svg'), 'utf8')).toBe('theme')
  expect(readFileSync(join(dist, 'theme/icons/addon.svg'), 'utf8')).toBe('addon')
  expect(readFileSync(join(dist, 'theme/icons/shared.svg'), 'utf8')).toBe('addon')
  expect(readFileSync(join(dist, 'icons/deck.svg'), 'utf8')).toBe('deck')
})

it('lets custom static copy targets replace the defaults', async () => {
  const dist = await buildDeck({
    staticCopy: {
      targets: [
        { src: 'index.html', dest: 'custom' },
      ],
    },
  })
  expect(existsSync(join(dist, 'custom/index.html'))).toBe(true)
  expect(existsSync(join(dist, 'theme'))).toBe(false)
})
