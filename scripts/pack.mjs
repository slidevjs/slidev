import { resolve } from 'node:path'
import process from 'node:process'
import { $, argv, cd, fs } from 'zx'

const WORKSPACE_ROOT = process.cwd()
const PKG_ROOT = resolve(WORKSPACE_ROOT, argv._[0])

const packages = {
  'types': './packages/types',
  'parser': './packages/parser',
  'addon-anime': './packages/addon-anime',
  'addon-comark': './packages/addon-comark',
  'addon-drawing': './packages/addon-drawing',
  'addon-katex': './packages/addon-katex',
  'addon-mermaid': './packages/addon-mermaid',
  'addon-monaco': './packages/addon-monaco',
  'addon-plantuml': './packages/addon-plantuml',
  'addon-pwa': './packages/addon-pwa',
  'addon-recording': './packages/addon-recording',
  'addon-twoslash': './packages/addon-twoslash',
  'addon-typst': './packages/addon-typst',
  'addon-vue-jsx': './packages/addon-vue-jsx',
  'addon-vueuse-motion': './packages/addon-vueuse-motion',
  'export': './packages/export',
  'mcp': './packages/mcp',
  'cli': './packages/slidev',
  'client': './packages/client',
  'create-app': './packages/create-app',
}

async function replaceDeps() {
  cd(WORKSPACE_ROOT)
  for (const path of Object.values(packages)) {
    console.log('[pack] replaceDeps', path)
    const pkgJson = JSON.parse(await fs.readFile(`${path}/package.json`, 'utf-8'))
    for (const name in packages) {
      const pkg = `@slidev/${name}`
      if (pkgJson.dependencies?.[pkg])
        pkgJson.dependencies[pkg] = `file:${PKG_ROOT}/${name}.tgz`
      if (pkgJson.devDependencies?.[pkg])
        pkgJson.devDependencies[pkg] = `file:${PKG_ROOT}/${name}.tgz`
    }
    await fs.writeFile(`${path}/package.json`, JSON.stringify(pkgJson, null, 2))
  }
}

async function pack() {
  await replaceDeps()
  await fs.mkdir(PKG_ROOT, { recursive: true })
  for (const [name, path] of Object.entries(packages)) {
    console.log('[pack] pack', path)
    cd(resolve(WORKSPACE_ROOT, path))
    const { stdout } = await $`pnpm pack`
    await fs.move(stdout.split('\n').filter(Boolean).at(-1).trim(), `${PKG_ROOT}/${name}.tgz`)
  }
}

console.log('[pack] start packing...')
await pack()
console.log('[pack] done')
