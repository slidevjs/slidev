import { useLocalStorage } from '@vueuse/core'
import { shallowRef } from 'vue'

export type PresenterCameraPreviewMode = 'silhouette' | 'outline' | 'live' | 'hidden'

export const showRecordingDialog = shallowRef(false)
export const currentCamera = useLocalStorage<string>('slidev-camera', 'default', { listenToStorageChanges: false })
export const currentMic = useLocalStorage<string>('slidev-mic', 'default', { listenToStorageChanges: false })
export const presenterCameraPreviewMode = useLocalStorage<PresenterCameraPreviewMode>('slidev-presenter-camera-mode', 'silhouette', { listenToStorageChanges: false })
