import type { NavOperations, ShortcutOptions } from '@slidev/types'
import { and, not, or } from '@vueuse/math'
import setups from '#slidev/setups/shortcuts'
import { useDrawings } from '../composables/useDrawings'
import { useNav } from '../composables/useNav'
import { toggleDark } from '../logic/dark'
import { activeDragElement, magicKeys, showGotoDialog, showOverview, toggleOverview } from '../state'
import { downloadPDF } from '../utils'
import { currentOverviewPage, downOverviewPage, nextOverviewPage, prevOverviewPage, upOverviewPage } from './../logic/overview'

export default function setupShortcuts() {
  const { go, goFirst, goLast, next, nextSlide, prev, prevSlide, goLeft, goRight, goUp, goDown, hasGrid } = useNav()
  const { drawingAllowed, drawingEnabled } = useDrawings()
  const isDrawingActive = and(drawingAllowed, drawingEnabled)
  const { escape, space, shift, left, right, up, down, enter, d, g, o, '`': backtick } = magicKeys

  const context: NavOperations = {
    next,
    prev,
    nextSlide,
    prevSlide,
    go,
    goFirst,
    goLast,
    goLeft,
    goRight,
    goUp,
    goDown,
    downloadPDF,
    toggleDark,
    toggleOverview,
    toggleDrawing: () => {
      if (drawingAllowed.value)
        drawingEnabled.value = !drawingEnabled.value
    },
    escapeOverview: () => showOverview.value = false,
    showGotoDialog: () => showGotoDialog.value = !showGotoDialog.value,
  }

  const navViaArrowKeys = and(not(showOverview), not(activeDragElement))

  let shortcuts: ShortcutOptions[] = [
    {
      name: 'next_space',
      key: and(space, not(shift)),
      fn: next,
      autoRepeat: true,
    },
    {
      name: 'prev_space',
      key: and(space, shift),
      fn: prev,
      autoRepeat: true,
    },
    // In grid mode: left/right navigate between columns; up/down navigate within a column.
    // In linear mode: left/right navigate clicks/slides; up/down jump between slides.
    {
      name: 'next_right',
      key: and(right, not(shift), navViaArrowKeys),
      fn: () => hasGrid.value
        ? goRight()
        : next(),
      autoRepeat: true,
    },
    {
      name: 'prev_left',
      key: and(left, not(shift), navViaArrowKeys),
      fn: () => hasGrid.value
        ? goLeft()
        : prev(),
      autoRepeat: true,
    },
    {
      name: 'next_page_key',
      key: 'pageDown',
      fn: next,
      autoRepeat: true,
    },
    {
      name: 'prev_page_key',
      key: 'pageUp',
      fn: prev,
      autoRepeat: true,
    },
    {
      name: 'next_down',
      key: and(down, navViaArrowKeys),
      fn: () => hasGrid.value
        ? goDown()
        : nextSlide(),
      autoRepeat: true,
    },
    {
      name: 'prev_up',
      key: and(up, navViaArrowKeys),
      fn: () => hasGrid.value
        ? goUp()
        : prevSlide(),
      autoRepeat: true,
    },
    // In grid mode: shift+right/left do linear next/prev (click-aware); in linear mode: jump to next/prev slide
    {
      name: 'next_shift',
      key: and(right, shift, navViaArrowKeys),
      fn: () => hasGrid.value
        ? next()
        : nextSlide(),
      autoRepeat: true,
    },
    {
      name: 'prev_shift',
      key: and(left, shift, navViaArrowKeys),
      fn: () => hasGrid.value
        ? prev()
        : prevSlide(),
      autoRepeat: true,
    },
    {
      name: 'toggle_dark',
      key: and(d, not(isDrawingActive)),
      fn: toggleDark,
    },
    {
      name: 'toggle_overview',
      key: and(or(o, backtick), not(isDrawingActive)),
      fn: toggleOverview,
    },
    {
      name: 'hide_overview',
      key: and(escape, not(isDrawingActive)),
      fn: () => showOverview.value = false,
    },
    {
      name: 'goto',
      key: and(g, not(isDrawingActive)),
      fn: () => showGotoDialog.value = !showGotoDialog.value,
    },
    {
      name: 'next_overview',
      key: and(right, showOverview),
      fn: nextOverviewPage,
      autoRepeat: true,
    },
    {
      name: 'prev_overview',
      key: and(left, showOverview),
      fn: prevOverviewPage,
      autoRepeat: true,
    },
    {
      name: 'up_overview',
      key: and(up, showOverview),
      fn: upOverviewPage,
      autoRepeat: true,
    },
    {
      name: 'down_overview',
      key: and(down, showOverview),
      fn: downOverviewPage,
      autoRepeat: true,
    },
    {
      name: 'goto_from_overview',
      key: and(enter, showOverview),
      fn: () => {
        go(currentOverviewPage.value)
        showOverview.value = false
      },
    },
  ]

  const baseShortcutNames = new Set(shortcuts.map(s => s.name))

  for (const setup of setups) {
    shortcuts = setup(context, shortcuts)
  }

  const remainingBaseShortcutNames = shortcuts.filter(s => s.name && baseShortcutNames.has(s.name))
  if (remainingBaseShortcutNames.length === 0) {
    const message = [
      '========== WARNING ==========',
      'defineShortcutsSetup did not return any of the base shortcuts.',
      'See https://sli.dev/custom/config-shortcuts.html for migration.',
      'If it is intentional, return at least one shortcut with one of the base names (e.g. name:"goto").',
    ].join('\n\n')
    // eslint-disable-next-line no-alert
    alert(message)

    console.warn(message)
  }

  return shortcuts
}
