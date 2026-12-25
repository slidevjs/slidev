import type { TimesplitInput } from '@slidev/parser/utils'
import type { Ref } from 'vue'
import { parseTimesplits } from '@slidev/parser/utils'
import { computed } from 'vue'

export function useTimesplit(inputs: Ref<TimesplitInput[]>, currentSlideNo: Ref<number>, passed: Ref<number>) {
  const targets = computed(() => {
    try {
      return parseTimesplits(inputs.value).slice(0, -1)
    }
    catch (error) {
      console.warn('[Slidev]', error)
      return []
    }
  })
  const target = computed(() => targets.value.find(split => split.noEnd >= currentSlideNo.value))
  return computed(() => {
    if (!target.value)
      return

    const remaining = target.value.timestampEnd - passed.value
    const seconds = Math.floor(Math.abs(remaining))
    return {
      slide: target.value.noEnd,
      time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
      overtime: remaining < 0,
    }
  })
}
