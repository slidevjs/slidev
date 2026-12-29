import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockConfigs = {
  remote: false,
}

vi.mock('#slidev/configs', () => ({
  default: mockConfigs,
}))

vi.mock('#slidev/setups/routes', () => ({
  default: [],
}))

describe('setupRoutes', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.unstubAllGlobals()
    mockConfigs.remote = false
    vi.stubGlobal('__SLIDEV_FEATURE_PRESENTER__', true)
    vi.stubGlobal('__SLIDEV_FEATURE_PRINT__', false)
    vi.stubGlobal('__SLIDEV_FEATURE_BROWSER_EXPORTER__', false)
  })

  it('registers the /clicker route when presenter feature is enabled', async () => {
    const { default: setupRoutes } = await import('./routes')
    const routes = setupRoutes()
    const clickerRoute = routes.find(r => r.name === 'clicker')

    expect(clickerRoute).toBeDefined()
    expect(clickerRoute?.path).toBe('/clicker')
    expect(typeof clickerRoute?.beforeEnter).toBe('function')
  })

  it('omits the /clicker route when presenter feature is disabled', async () => {
    vi.stubGlobal('__SLIDEV_FEATURE_PRESENTER__', false)
    const { default: setupRoutes } = await import('./routes')
    const routes = setupRoutes()

    expect(routes.find(r => r.name === 'clicker')).toBeUndefined()
  })

  it('requires a server session for presenter routes and keeps slides public', async () => {
    mockConfigs.remote = true
    vi.stubGlobal('__SLIDEV_FEATURE_PRINT__', true)
    vi.stubGlobal('__SLIDEV_FEATURE_BROWSER_EXPORTER__', true)
    const fetch = vi.fn().mockResolvedValue({ ok: false })
    vi.stubGlobal('fetch', fetch)
    const { default: setupRoutes } = await import('./routes')
    const routes = setupRoutes()
    expect(routes.find(r => r.name === 'play')?.beforeEnter).toBeUndefined()
    for (const path of [
      '/clicker',
      '/entry',
      '/overview',
      '/notes',
      '/notes-edit',
      '/presenter/:no',
      '/print',
      '/presenter/print',
      '/export/:no?',
    ]) {
      const guard = routes.find(r => r.path === path)?.beforeEnter as (to: any) => any
      const to = {
        path,
        query: { password: 'ignored' },
        params: {},
      }
      expect(await guard(to)).toMatchObject({
        name: 'login',
        query: { next: path },
      })
      fetch.mockResolvedValueOnce({ ok: true, status: 204 })
      expect(await guard(to)).toBe(true)
    }
  })
})
