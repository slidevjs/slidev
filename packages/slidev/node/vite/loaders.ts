import type { ResolvedSlidevOptions, SlideInfo, SlidePatch, SlidevData, SlidevServerOptions } from '@slidev/types'
import type { ModuleNode, Plugin, Rolldown, ViteDevServer } from 'vite'
import type { VirtualModuleContext } from '../virtual/types'
import { notNullish, range } from '@antfu/utils'
import * as parser from '@slidev/parser/fs'
import equal from 'fast-deep-equal'
import MarkdownExit from 'markdown-exit'
import YAML from 'yaml'
import setupIndexHtml from '../setups/indexHtml'
import setupTransformers from '../setups/transformers'
import markdownItLink from '../syntax/link'
import { applyNotesAutoRuby, createMakeAbsoluteImportGlob, getBodyJson, resolveFrontmatterBaseUrl, updateFrontmatterPatch } from '../utils'
import { templates } from '../virtual'
import { templateConfigs } from '../virtual/configs'
import { resolveSetupTemplate } from '../virtual/setups'
import { templateSlides, VIRTUAL_SLIDE_PREFIX } from '../virtual/slides'
import { templateTitleRendererMd } from '../virtual/titles'
import { regexSlideFacadeId, regexSlideReqPath, regexSlideSourceId } from './common'
import { createNoteHighlight } from './note-highlight'

const RE_SLIDEV_VIRTUAL_OR_SOURCE = /^\/@slidev\/|__slidev_/
const RE_SLIDEV_LOAD = /^\/@slidev\/|__slidev_|\.md$/
const templateMap = new Map(templates.map(t => [t.id, t]))

export function createSlidesLoader(
  options: ResolvedSlidevOptions,
  serverOptions: SlidevServerOptions,
): Plugin {
  const { data, mode, utils, withoutNotes } = options

  let notesMdPromise: Promise<MarkdownExit> | undefined
  function getNotesMd() {
    if (!notesMdPromise) {
      notesMdPromise = (async () => {
        const md = MarkdownExit({
          html: true,
          highlight: createNoteHighlight(utils.shiki, utils.shikiOptions),
        })
        md.use(markdownItLink)
        const extras = await setupTransformers(options.setupRoots ?? options.roots ?? [])
        for (const plugin of extras.markdown ?? []) {
          if (plugin)
            await plugin(md, options, { target: 'note' })
        }
        return md
      })()
    }
    return notesMdPromise
  }

  const hmrSlidesIndexes = new Set<number>()
  let server: ViteDevServer | undefined
  let skipHmr: { filePath: string, fileContent: string } | null = null
  let base = options.base ?? '/'
  const makeAbsoluteImportGlob = createMakeAbsoluteImportGlob(options.userRoot)

  interface ResolvedSourceIds {
    md: string[]
    frontmatter: string[]
  }
  let sourceIds = resolveSourceIds(data)
  let pendingUpdate: symbol | undefined

  function resolveSourceIds(data: SlidevData) {
    const ids: ResolvedSourceIds = {
      md: [],
      frontmatter: [],
    }
    for (const type of ['md', 'frontmatter'] as const) {
      for (let i = 0; i < data.slides.length; i++) {
        ids[type].push(`${data.slides[i].source.filepath}__slidev_${i + 1}.${type}`)
      }
    }
    return ids
  }

  function updateServerWatcher() {
    if (!server)
      return
    server.watcher.add(Object.keys(data.watchFiles))
  }

  function getFrontmatter(pageNo: number) {
    const defaults = (data.headmatter?.defaults || {}) as Record<string, any>
    const slide = data.slides[pageNo]?.frontmatter || {}
    const exportOption = parser.mergeSlideExport(
      data.headmatter?.export,
      defaults.export,
      slide.export,
    )
    const frontmatter: Record<string, any> = {
      // `dir` in the headmatter applies to the whole deck, so every slide inherits it
      ...(data.headmatter?.dir
        ? { dir: data.headmatter.dir }
        : {}),
      ...defaults,
      ...slide,
      ...(exportOption !== undefined
        ? { export: exportOption }
        : {}),
    }
    if (defaults.camera && typeof defaults.camera === 'object' && slide.camera && typeof slide.camera === 'object') {
      const merged: Record<string, any> = { ...defaults.camera }
      // A slide-level anchor replaces inherited x/y coordinates instead of being shadowed by them
      if (slide.camera.position != null || typeof slide.camera.x === 'string') {
        delete merged.x
        delete merged.y
      }
      for (const [k, v] of Object.entries(slide.camera)) {
        if (v != null)
          merged[k] = v
      }
      frontmatter.camera = merged
    }
    return resolveFrontmatterBaseUrl(frontmatter, base)
  }

  return {
    name: 'slidev:loader',
    enforce: 'pre',

    configResolved(config) {
      if (!options.base && config.base)
        base = config.base
    },

    configureServer(_server) {
      server = _server
      updateServerWatcher()

      server.middlewares.use(async (req, res, next) => {
        const match = req.url?.match(regexSlideReqPath)
        if (!match)
          return next()

        const [, no] = match
        const idx = Number.parseInt(no) - 1
        const targetSlide = data.slides[idx]
        if (!targetSlide) {
          res.statusCode = 404
          return res.end()
        }

        if (req.method === 'GET') {
          res.write(JSON.stringify(await withRenderedNote(targetSlide)))
          return res.end()
        }
        else if (req.method === 'POST') {
          const body: SlidePatch = await getBodyJson(req)
          const slide = targetSlide

          // An older load could publish stale data before the file watcher
          // sees this save, even when the editor requests a normal HMR update.
          if (pendingUpdate)
            pendingUpdate = Symbol('slide save')

          if (body.content != null) {
            if (body.content !== slide.source.content)
              hmrSlidesIndexes.add(idx)
            slide.content = slide.source.content = slide.source.contentRaw = body.content
          }
          if (body.frontmatterRaw != null) {
            if (body.frontmatterRaw.trim() === '') {
              slide.source.frontmatterDoc = slide.source.frontmatterStyle = undefined
            }
            else {
              const parsed = YAML.parseDocument(body.frontmatterRaw)
              if (parsed.errors.length)
                console.error('ERROR when saving frontmatter', parsed.errors)
              else
                slide.source.frontmatterDoc = parsed
            }
          }
          if (body.note != null)
            slide.note = slide.source.note = body.note
          if (body.frontmatter) {
            const errors = slide.source.frontmatterDoc?.errors
            if (errors?.length) {
              console.error('ERROR when saving frontmatter', errors)
            }
            else {
              updateFrontmatterPatch(slide.source, body.frontmatter)
              Object.assign(slide.frontmatter, body.frontmatter)
            }
          }

          parser.prettifySlide(slide.source)
          const fileContent = await parser.save(data.markdownFiles[slide.source.filepath])
          if (body.skipHmr) {
            skipHmr = {
              filePath: slide.source.filepath,
              fileContent,
            }
            server?.moduleGraph.invalidateModule(
              server.moduleGraph.getModuleById(sourceIds.md[idx])!,
            )
            if (body.frontmatter) {
              server?.moduleGraph.invalidateModule(
                server.moduleGraph.getModuleById(sourceIds.frontmatter[idx])!,
              )
            }
          }

          res.statusCode = 200
          res.write(JSON.stringify(await withRenderedNote(slide)))
          return res.end()
        }

        next()
      })
    },

    async handleHotUpdate(ctx) {
      const forceChangedSlides = data.watchFiles[ctx.file]
      if (!forceChangedSlides)
        return

      const canSkip = !pendingUpdate
      const id = Symbol(ctx.file)
      pendingUpdate = id
      for (const index of forceChangedSlides) {
        hmrSlidesIndexes.add(index)
      }

      const newData = await serverOptions.loadData?.({
        [ctx.file]: await ctx.read(),
      })

      if (!newData || id !== pendingUpdate)
        return []

      if (skipHmr?.filePath === ctx.file && newData.markdownFiles[ctx.file]?.raw === skipHmr.fileContent) {
        skipHmr = null
        // A drag save can also supersede a pending edit to another watched file.
        if (canSkip) {
          pendingUpdate = undefined
          return []
        }
      }

      // Build the next HTML without publishing the new slide data or re-running
      // server setup (Shiki, etc.) on every edit.
      const indexHtml = await setupIndexHtml({ ...options, data: newData })
      if (id !== pendingUpdate)
        return []

      const moduleIds = new Set<string>()
      const changedSlides = new Set(hmrSlidesIndexes)
      const updates: (() => void)[] = []

      const newSourceIds = resolveSourceIds(newData)
      for (const type of ['md', 'frontmatter'] as const) {
        const old = sourceIds[type]
        const newIds = newSourceIds[type]
        for (let i = 0; i < newIds.length; i++) {
          if (old[i] !== newIds[i]) {
            moduleIds.add(`${VIRTUAL_SLIDE_PREFIX}${i + 1}/${type}`)
          }
        }
      }

      if (data.slides.length !== newData.slides.length) {
        moduleIds.add(templateSlides.id)
      }

      if (
        !equal(data.headmatter.defaults, newData.headmatter.defaults)
        || data.headmatter.dir !== newData.headmatter.dir
        || !equal(data.headmatter.export, newData.headmatter.export)
      ) {
        moduleIds.add(templateSlides.id)
        range(data.slides.length).map(i => changedSlides.add(i))
      }

      if (!equal(data.config, newData.config))
        moduleIds.add(templateConfigs.id)

      const featuresChanged = !equal(data.features, newData.features)

      const length = Math.min(data.slides.length, newData.slides.length)

      // Only titles are baked into `/@slidev/title-renderer.md`. Invalidating that
      // virtual module on every content change dead-ends HMR under Vite 8 when the
      // module is not self-accepting (#2784). Skip it unless a title (or slide count) changed.
      const titlesChanged = data.slides.length !== newData.slides.length
        || range(length).some(i => data.slides[i].title?.trim() !== newData.slides[i].title?.trim())

      for (let i = 0; i < length; i++) {
        const a = data.slides[i]
        const b = newData.slides[i]

        if (a.gridCol !== b.gridCol || a.gridRow !== b.gridRow)
          moduleIds.add(templateSlides.id)

        if (
          !changedSlides.has(i)
          && a.content.trim() === b.content.trim()
          && a.title?.trim() === b.title?.trim()
          && equal(a.frontmatter, b.frontmatter)
          && a.gridCol === b.gridCol
          && a.gridRow === b.gridRow
        ) {
          if (a.note !== b.note) {
            const note = b.note || ''
            const noteHTML = await renderNote(note)
            updates.push(() => ctx.server.hot.send('slidev:update-note', { no: i + 1, note, noteHTML }))
          }
          continue
        }

        const slide = await withRenderedNote(b)
        updates.push(() => ctx.server.hot.send('slidev:update-slide', { no: i + 1, data: slide }))
        changedSlides.add(i)
      }

      // A newer save may have finished while rendering notes.
      if (id !== pendingUpdate)
        return []

      // Snippet imports (`<<<` and inside magic-move) add their files to `watchFiles`
      // when a slide is rendered, not when it is parsed, so the reloaded data does
      // not have them. Keep them, or later edits to those files are ignored.
      for (const [file, indexes] of Object.entries(data.watchFiles)) {
        if (!data.markdownFiles[file] && !newData.watchFiles[file])
          newData.watchFiles[file] = indexes
      }

      Object.assign(data, newData)
      utils.indexHtml = indexHtml
      sourceIds = newSourceIds
      hmrSlidesIndexes.clear()
      pendingUpdate = undefined

      for (const send of updates)
        send()
      if (featuresChanged)
        ctx.server.hot.send({ type: 'full-reload' })

      if (titlesChanged)
        moduleIds.add(templateTitleRendererMd.id)

      for (const idx of changedSlides) {
        moduleIds.add(sourceIds.frontmatter[idx])
      }

      const reloadBeforeOthers: ModuleNode[] = []
      const vueModules: ModuleNode[] = []
      for (const idx of changedSlides) {
        const main = ctx.server.moduleGraph.getModuleById(sourceIds.md[idx])
        if (main) {
          const styles = [...main.clientImportedModules].filter(m => m.id?.includes(`&type=style`))
          if (styles.length) {
            // `pluginVue.transform(mainModule)` must be called before `pluginVue.load(styleModule)`
            // to refresh the internal descriptor cache of `@vitejs/plugin-vue`
            reloadBeforeOthers.push(main)
            vueModules.push(...styles)
          }
          else {
            vueModules.push(main)
          }
        }
      }

      await Promise.all(reloadBeforeOthers.map(m => ctx.server.reloadModule(m)))

      const moduleEntries = [
        ...ctx.modules.filter(i => i.id && options.utils?.hmrVirtualModules?.has(i.id)),
        ...vueModules,
        ...Array.from(moduleIds).map(id => ctx.server.moduleGraph.getModuleById(id)),
      ]
        .filter(notNullish)
        .filter(i => !i.id?.startsWith('/@id/@vite-icons'))

      updateServerWatcher()

      return moduleEntries
    },

    resolveId: {
      order: 'pre',
      filter: { id: RE_SLIDEV_VIRTUAL_OR_SOURCE },
      handler(id) {
        if (id.startsWith('/@slidev/') || id.includes('__slidev_'))
          return id
        return null
      },
    },

    transform: {
      // Snippet imports register their files in `watchFiles` while the slide is
      // rendered by the Markdown plugin, so watch them once that has happened.
      order: 'post',
      filter: { id: regexSlideSourceId },
      handler(_code, id) {
        if (server && regexSlideSourceId.test(id))
          updateServerWatcher()
      },
    },

    load: {
      filter: { id: RE_SLIDEV_LOAD },
      async handler(id): Promise<Rolldown.LoadResult> {
        const template = templateMap.get(id) ?? resolveSetupTemplate(id)
        if (template) {
          const templateContext: VirtualModuleContext = {
            resolve: this.resolve.bind(this),
            makeAbsoluteImportGlob,
          }
          const templateOptions = base === options.base
            ? options
            : { ...options, base }
          return {
            code: await template.getContent.call(templateContext, templateOptions),
            map: { mappings: '' },
          }
        }

        const matchFacade = id.match(regexSlideFacadeId)
        if (matchFacade) {
          const [, no, type] = matchFacade
          const idx = +no - 1
          const sourceId = JSON.stringify(sourceIds[type as 'md' | 'frontmatter'][idx])
          return [
            `export * from ${sourceId}`,
            `export { default } from ${sourceId}`,
          ].join('\n')
        }

        const matchSource = id.match(regexSlideSourceId)
        if (matchSource) {
          const [, no, type] = matchSource
          const idx = +no - 1
          const slide = data.slides[idx]
          if (!slide)
            return

          if (type === 'md') {
            return {
              code: slide.content,
              map: { mappings: '' },
            }
          }
          else if (type === 'frontmatter') {
            const slideBase = {
              ...(await withRenderedNote(slide)),
              frontmatter: undefined,
              source: undefined,
              importChain: undefined,
              // The runtime image preloader reads `slide.images`, but `source` is
              // stripped just above — carry the extracted image URLs onto the client
              // slide so runtime preloading actually receives them.
              images: resolveFrontmatterBaseUrl(slide.images ?? slide.source?.images, base),
              // remove raw content in build, optimize the bundle size
              ...(mode === 'build'
                ? { raw: '', content: '', note: '' }
                : {}),
            }
            const fontmatter = getFrontmatter(idx)

            return {
              code: [
                '// @unocss-include',
                'import { computed, reactive, shallowReactive } from "vue"',
                `export const frontmatterData = ${JSON.stringify(fontmatter)}`,
                // handle HMR, update frontmatter with update
                'if (import.meta.hot) {',
                '  import.meta.hot.data.frontmatter ??= reactive(frontmatterData)',
                '  import.meta.hot.accept(({ frontmatterData: update }) => {',
                '    const frontmatter = import.meta.hot.data.frontmatter',
                '    Object.keys(frontmatter).forEach(key => {',
                '      if (!(key in update)) delete frontmatter[key]',
                '    })',
                '    Object.assign(frontmatter, update)',
                '  })',
                '}',
                'export const frontmatter = import.meta.hot ? import.meta.hot.data.frontmatter : reactive(frontmatterData)',
                'export default frontmatter',
                'export const meta = shallowReactive({',
                '  get layout(){ return frontmatter.layout },',
                '  get transition(){ return frontmatter.transition },',
                '  get class(){ return frontmatter.class },',
                '  get clicks(){ return frontmatter.clicks },',
                '  get name(){ return frontmatter.name },',
                '  get preload(){ return frontmatter.preload },',
                // No need to be reactive, as it's only used once after reload
                '  slide: {',
                `    ...(${JSON.stringify(slideBase)}),`,
                `    frontmatter,`,
                `    filepath: ${JSON.stringify(mode === 'dev'
                  ? slide.source.filepath
                  : '')},`,
                `    start: ${JSON.stringify(slide.source.start)},`,
                `    sourceIndex: ${JSON.stringify(slide.source.index)},`,
                `    id: ${idx},`,
                `    no: ${no},`,
                '  },',
                '  __clicksContext: null,',
                '  __preloaded: false,',
                '})',
              ].join('\n'),
              map: { mappings: '' },
            }
          }
        }

        // Entry files, shouldn't be processed by MarkdownIt
        if (data.markdownFiles[id])
          return ''
      },
    },
  }

  async function renderNote(text: string = '') {
    if (withoutNotes || !text)
      return ''

    let clickCount = 0
    const notesAutoRuby: Record<string, string | undefined> = (data.headmatter as any).notesAutoRuby || {}

    // Apply [click] marker
    const md = text
      // replace [click] marker with span
      .replace(/\[click(?::(\d+))?\]/gi, (_, count = 1) => {
        clickCount += Number(count)
        return `<span class="slidev-note-click-mark" data-clicks="${clickCount}"></span>`
      })

    const notesMd = await getNotesMd()
    return notesMd.renderAsync(applyNotesAutoRuby(md, notesAutoRuby))
  }

  async function withRenderedNote(data: SlideInfo): Promise<SlideInfo> {
    return {
      ...data,
      ...withoutNotes && { note: '' },
      noteHTML: await renderNote(data?.note),
    }
  }
}
