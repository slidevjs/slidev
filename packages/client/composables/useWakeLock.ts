import { useWakeLock as useVueUseWakeLock } from '@vueuse/core'
import { watch } from 'vue'
import { wakeLockEnabled } from '../state'

export function useWakeLock() {
  const { request, release } = useVueUseWakeLock()

  watch(
    wakeLockEnabled,
    async (enabled) => {
      if (!enabled) {
        await release()
        return
      }
      try {
        await request('screen')
      }
      catch (error) {
        // Browsers may refuse, e.g. in battery saver mode or in an iframe without permission
        console.warn('[slidev] Failed to keep the screen awake', error)
      }
    },
    { immediate: true },
  )
}
