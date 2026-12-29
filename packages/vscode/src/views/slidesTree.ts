import type { SourceSlideInfo } from '@slidev/types'
import type { TreeViewNode } from 'reactive-vscode'
import { isDeepEqual } from '@antfu/utils'
import { parse, stringify } from '@slidev/parser/core'
import { computed, defineService, shallowRef, useTreeView, watch, watchEffect } from 'reactive-vscode'
import { DataTransferItem, Position, Range, ThemeIcon, TreeItemCollapsibleState, Uri, window, workspace, WorkspaceEdit } from 'vscode'
import { useFocusedSlide } from '../composables/useFocusedSlide'
import { activeData } from '../projects'
import { getSlidesTitle } from '../utils/getSlidesTitle'
import { canDeleteSlide, getSlideDeletionLines, hasSameSlides } from '../utils/slideDeletion'
import { moveSlides } from '../utils/slideReorder'
import { toRelativePath } from '../utils/toRelativePath'

export const slideMineType = 'application/slidev.slide'

const layoutIconMap = {
  'center': 'symbol-constant', // TODO: a better icon
  'cover': 'home',
  'default': 'window',
  'end': 'primitive-square',
  'fact': 'comment',
  'full': 'screen-full',
  'iframe-left': 'layout-sidebar-left',
  'iframe-right': 'layout-sidebar-right',
  'iframe': 'globe',
  'image-left': 'layout-sidebar-left',
  'image-right': 'layout-sidebar-right',
  'image': 'file-media', // TODO: a better icon
  'intro': 'debug-step-into',
  'outro': 'debug-step-out',
  'none': 'layout-statusbar',
  'quote': 'quote',
  'section': 'symbol-module', // TODO: a better icon
  'statement': 'megaphone',
  'two-cols-header': 'symbol-struct',
  'two-cols': 'split-horizontal',
} as Record<string, string>

export interface SlidesTreeNode extends TreeViewNode {
  markdownPath: string
  slideIndex: number
  readonly children?: this[]
}

export const useSlidesTree = defineService(() => {
  const { focusedSourceSlide, gotoSlide } = useFocusedSlide()

  const treeData = computed(() => {
    const data = activeData.value
    if (!data)
      return null

    const sourceToNode = new Map<string, SlidesTreeNode>()
    const createNode = (slide: SourceSlideInfo, children?: SlidesTreeNode[]): SlidesTreeNode => {
      const isFirstSlide = data.entry.slides.findIndex(s => s === slide) === 0
      const layoutName = slide.frontmatter.layout || (isFirstSlide ? 'cover' : 'default')
      const slideNo = slide.imports
        ? 0
        : data.slides.findIndex(s => s.source === slide) + 1
      const label = slide.imports
        ? ''
        : `${slideNo}. ${slide.title || '(Untitled)'}`
      const description = slide.imports
        ? toRelativePath(slide.imports[0].filepath)
        : undefined
      const icon = slide.imports
        ? 'link-external'
        : layoutIconMap[layoutName] ?? 'window'
      const collapsibleState = children?.length ? TreeItemCollapsibleState.Expanded : TreeItemCollapsibleState.None

      const node: SlidesTreeNode = {
        markdownPath: slide.filepath,
        slideIndex: slide.index,
        children,
        treeItem: {
          label,
          description,
          contextValue: canDeleteSlide(data.entry, slide)
            ? '<slide><deletable>'
            : '<slide>',
          iconPath: new ThemeIcon(icon),
          collapsibleState,
          command: {
            command: 'slidev.goto',
            title: 'Goto',
            arguments: [slide.filepath, slide.index],
          },
        },
      }
      sourceToNode.set(`${slide.filepath}:${slide.index}`, node)
      return node
    }
    const buildNodes = (slides: SourceSlideInfo[]): SlidesTreeNode[] => {
      const groups: { slide: SourceSlideInfo, nested: SourceSlideInfo[] }[] = []
      for (const slide of slides) {
        const prevNested = groups.at(-1)?.nested.at(-1)
        const startsNewSrcStack = Boolean(slide.frontmatter.src && prevNested?.frontmatter.src && prevNested.frontmatter.nested)
        if (slide.frontmatter.nested && groups.length && !startsNewSrcStack)
          groups.at(-1)!.nested.push(slide)
        else
          groups.push({ slide, nested: [] })
      }
      return groups.map(({ slide, nested }) => {
        const children = [
          ...(slide.imports
            ? buildNodes(slide.imports)
            : []),
          ...nested.map(s => createNode(s, s.imports
            ? buildNodes(s.imports)
            : undefined)),
        ]
        return createNode(slide, children.length ? children : undefined)
      })
    }
    return {
      items: buildNodes(data.entry.slides),
      sourceToNode,
    }
  })

  const treeItems = shallowRef<SlidesTreeNode[]>([])
  const sourceToNode = shallowRef(new Map<string, SlidesTreeNode>())
  watch(treeData, (treeData) => {
    const newItems = treeData?.items || []
    if (!isDeepEqual(treeItems.value, newItems)) {
      treeItems.value = newItems
      sourceToNode.value = treeData?.sourceToNode || new Map()
    }
  }, { immediate: true })

  const treeView = useTreeView(
    'slidev-slides-tree',
    treeItems,
    {
      canSelectMany: true,
      dragAndDropController: {
        dragMimeTypes: [slideMineType],
        dropMimeTypes: [slideMineType],
        handleDrag(source, dataTransfer) {
          const data = activeData.value
          if (!data) {
            window.showErrorMessage(`Cannot drag and drop slides: No active slides project.`)
            return
          }
          const sources = source.map(node => data.markdownFiles[node.markdownPath]?.slides[node.slideIndex]).filter(Boolean)
          dataTransfer.set(slideMineType, new DataTransferItem(sources))
        },
        async handleDrop(target, dataTransfer) {
          const slides: SourceSlideInfo[] = dataTransfer.get(slideMineType)?.value
          const data = activeData.value
          if (!slides?.length || !target || !data)
            return
          if (slides.length === 0) {
            window.showErrorMessage(`Cannot drag and drop slides: None of the selected slides are in the entry Markdown.`)
            return
          }
          if (slides.includes(data.entry.slides[0])) {
            window.showErrorMessage(`Cannot drag and drop slides: The first slide holds the headmatter and can't be moved.`)
            return
          }
          const { changed, newIndex } = moveSlides(data.markdownFiles, slides, data.markdownFiles[target.markdownPath], target.slideIndex)

          // Edit the documents instead of the files on disk, so that unsaved changes are kept and the move can be undone.
          const edit = new WorkspaceEdit()
          const documents = await Promise.all(changed.map(markdown => workspace.openTextDocument(Uri.file(markdown.filepath))))
          // The slides tree may not have caught up with the latest edit yet.
          const versions = documents.map(document => document.version)
          const currents = await Promise.all(documents.map((document, i) => parse(document.getText(), changed[i].filepath)))
          const isStale = currents.some((current, i) => documents[i].version !== versions[i] || !hasSameSlides(current, data.markdownFiles[changed[i].filepath]))
          if (isStale) {
            window.showErrorMessage('Cannot drag and drop slides: The Markdown file has changed. Please try again.')
            return
          }
          const wasDirty = documents.map(document => document.isDirty)
          documents.forEach((document, i) => {
            const fullRange = document.validateRange(new Range(0, 0, document.lineCount, 0))
            edit.replace(document.uri, fullRange, stringify(changed[i]))
          })
          if (!await workspace.applyEdit(edit)) {
            window.showErrorMessage('Cannot drag and drop slides: Failed to edit the Markdown files.')
            return
          }
          await Promise.all(documents.filter((_, i) => !wasDirty[i]).map(document => document.save()))

          setTimeout(async () => {
            await gotoSlide(target.markdownPath, newIndex)
          }, 100)
        },
      },
      showCollapseAll: true,
      title: () => activeData.value
        ? `Slides: ${getSlidesTitle(activeData.value)}`
        : 'Slides',
    },
  )

  const focusedNode = computed(() => {
    if (!focusedSourceSlide.value)
      return null
    const { filepath, index } = focusedSourceSlide.value
    return sourceToNode.value.get(`${filepath}:${index}`)
  })
  watchEffect(() => {
    if (treeView.visible.value && focusedNode.value) {
      treeView.reveal(focusedNode.value, { select: true })
    }
  })

  return {
    treeView,
  }
})

export async function deleteSlide(node: SlidesTreeNode) {
  const data = activeData.value
  const markdown = data?.markdownFiles[node.markdownPath]
  const slide = markdown?.slides[node.slideIndex]
  if (!data || !markdown || !slide || !canDeleteSlide(data.entry, slide)) {
    window.showErrorMessage('Cannot delete slide: Only ordinary slides of the entry Markdown, except the first one, can be deleted.')
    return
  }

  const showChangedError = () => window.showErrorMessage('Cannot delete slide: The Markdown file has changed. Please try again.')
  const document = await workspace.openTextDocument(Uri.file(slide.filepath))
  const version = document.version
  const current = await parse(document.getText(), slide.filepath)
  const lines = getSlideDeletionLines(current.slides, slide.index)
  if (!lines || !hasSameSlides(current, markdown)) {
    showChangedError()
    return
  }

  const title = slide.title || '(Untitled)'
  const confirmed = await window.showWarningMessage(
    `Delete slide "${title}"?`,
    {
      modal: true,
      detail: toRelativePath(slide.filepath),
    },
    'Delete',
  )
  if (confirmed !== 'Delete')
    return

  // Any change while the dialog was open may have moved the slide, even to an identical one.
  if (document.isClosed || document.version !== version) {
    showChangedError()
    return
  }

  const end = lines.endLine < document.lineCount
    ? new Position(lines.endLine, 0)
    : document.lineAt(document.lineCount - 1).range.end
  const edit = new WorkspaceEdit()
  edit.delete(document.uri, new Range(new Position(lines.startLine, 0), end))

  const wasDirty = document.isDirty
  if (!await workspace.applyEdit(edit)) {
    window.showErrorMessage('Cannot delete slide: Failed to edit the Markdown file.')
    return
  }
  if (!wasDirty)
    await document.save()
}
