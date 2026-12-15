declare module 'virtual:pwa-register' {
  export interface RegisterSWOptions {
    immediate?: boolean
    onNeedRefresh?: () => void
    onOfflineReady?: () => void
    onRegisteredSW?: (swScriptUrl: string, registration: ServiceWorkerRegistration | undefined) => void
    onRegisterError?: (error: any) => void
  }

  export const __SLIDEV_PWA_STUB__: boolean | undefined
  export function registerSW(options?: RegisterSWOptions): (reloadPage?: boolean) => Promise<void>
}
