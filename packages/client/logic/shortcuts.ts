import type { ShortcutOptions } from '@slidev/types'
import type { Fn, KeyFilter } from '@vueuse/core'
import type { Ref } from 'vue'
import { onKeyStroke } from '@vueuse/core'
import { and, not } from '@vueuse/math'
import { watch } from 'vue'
import { useNav } from '../composables/useNav'
import setupShortcuts from '../setup/shortcuts'
import { fullscreen, isInputting, isOnFocus, magicKeys, shortcutsEnabled, shortcutsLocked } from '../state'
import { isPresentShortcut } from './utils'

export function registerShortcuts() {
  const { isPrintMode } = useNav()
  const enabled = and(not(isInputting), not(isOnFocus), not(isPrintMode), shortcutsEnabled, not(shortcutsLocked))

  const allShortcuts = setupShortcuts()
  const shortcuts = new Map<string | Ref<boolean>, ShortcutOptions>(
    allShortcuts.map((options: ShortcutOptions) => [options.key, options]),
  )

  shortcuts.forEach((options) => {
    if (options.fn)
      shortcut(options.key, options.fn, options.autoRepeat)
  })

  strokeShortcut('f', () => fullscreen.toggle())
  strokeShortcut(isPresentShortcut, (ev) => {
    ev.preventDefault() // Ctrl+F5 would otherwise reload the page
    fullscreen.toggle()
  })

  function shortcut(key: string | Ref<boolean>, fn: Fn, autoRepeat: boolean | string = false) {
    if (typeof key === 'string')
      key = magicKeys[key]

    const source = and(key, enabled)
    if (typeof autoRepeat === 'string') {
      // useMagicKeys updates the predicate before this listener runs.
      // Handle initial and repeated keydowns here, without a synthetic timer.
      return onKeyStroke(autoRepeat, () => {
        if (source.value)
          fn()
      })
    }

    let count = 0
    let timer: any
    const trigger = () => {
      clearTimeout(timer)
      if (!source.value) {
        count = 0
        return
      }
      if (autoRepeat) {
        timer = setTimeout(trigger, Math.max(1000 - count * 250, 150))
        count++
      }
      fn()
    }

    return watch(source, trigger, { flush: 'sync' })
  }

  function strokeShortcut(key: KeyFilter, fn: (ev: KeyboardEvent) => void) {
    return onKeyStroke(key, (ev) => {
      if (!enabled.value)
        return
      if (!ev.repeat)
        fn(ev)
    })
  }
}
