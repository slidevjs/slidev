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
  const pending = new Map<number, { content: string, note: string, noteDirty: boolean }>()
  let lastSave: Promise<unknown> = Promise.resolve()

  const { info, update } = useDynamicSlideInfo(currentSlideNo)
  const ready = computed(() => info.value != null)

  function save() {
    const no = slideNo
    if (no == null)
      return

    const previous = pending.get(no)
    const draft = { content: content.value, note: note.value, noteDirty }
    pending.set(no, draft)
    dirty = noteDirty = false

    // A slow earlier write must not overwrite a later clear.
    const send = async () => {
      // A previous save for this slide can still fail while this one waits.
      if (previous?.noteDirty)
        draft.noteDirty = true
      await update({
        ...parseSideEditorContent(draft.content),
        note: draft.noteDirty ? draft.note : undefined,
      }, no)
      draft.noteDirty = false
      if (pending.get(no) === draft)
        pending.delete(no)
    }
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
      // The server may still have an older version when we return to this slide.
      const draft = pending.get(no)
      note.value = draft?.note ?? (slide?.note || '').trim()
      const frontmatterPart = slide?.frontmatterRaw?.trim()
        ? `---\n${slide.frontmatterRaw.trim()}\n---\n\n`
        : ''
      content.value = draft?.content ?? frontmatterPart + (slide?.source.contentRaw || '').trim()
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

  return {
    content: contentRef,
    note: noteRef,
    ready,
    save,
  }
}
