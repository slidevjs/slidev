import type { Ref } from 'vue'
import { throttledWatch } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { parseSideEditorContent } from '../logic/sideEditor'
import { useDynamicSlideInfo } from './useSlideInfo'

export function useSideEditor(currentSlideNo: Ref<number>, isInputting: Ref<boolean>) {
  const content = ref('')
  const note = ref('')
  let slideNo: number | undefined
  let dirty = false
  let noteDirty = false
  let lastSave: Promise<unknown> = Promise.resolve()

  const { info, update } = useDynamicSlideInfo(currentSlideNo)

  function save() {
    const no = slideNo
    if (no == null)
      return

    const patch = {
      ...parseSideEditorContent(content.value),
      note: noteDirty ? note.value : undefined,
    }
    dirty = noteDirty = false
    // A slow earlier write must not overwrite a later clear.
    const send = () => update(patch, no)
    lastSave = lastSave.then(send, send)
    return lastSave
  }

  watch(
    [currentSlideNo, info],
    ([no, slide]) => {
      if (slideNo === no && (isInputting.value || dirty))
        return

      // Flush a throttled edit to its original slide before replacing the fields.
      if (dirty)
        save()

      slideNo = slide ? no : undefined
      note.value = (slide?.note || '').trim()
      const frontmatterPart = slide?.frontmatterRaw?.trim()
        ? `---\n${slide.frontmatterRaw.trim()}\n---\n\n`
        : ''
      content.value = frontmatterPart + (slide?.source.contentRaw || '').trim()
      dirty = noteDirty = false
    },
    { immediate: true },
  )

  const contentRef = computed({
    get() { return content.value },
    set(v) {
      if (content.value.trim() !== v.trim())
        dirty = true
      content.value = v
    },
  })

  const noteRef = computed({
    get() { return note.value },
    set(v) {
      note.value = v
      dirty = noteDirty = true
    },
  })

  throttledWatch(
    [content, note],
    () => {
      if (dirty)
        save()
    },
    { throttle: 500 },
  )

  return { content: contentRef, note: noteRef, save }
}
