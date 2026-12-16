import { useLocalStorage } from '@vueuse/core'
import { shallowRef } from 'vue'

export const showRecordingDialog = shallowRef(false)
export const currentCamera = useLocalStorage<string>('slidev-camera', 'default', { listenToStorageChanges: false })
export const currentMic = useLocalStorage<string>('slidev-mic', 'default', { listenToStorageChanges: false })
