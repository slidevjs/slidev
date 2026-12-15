import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockConfigs = {
  remote: false as string | boolean,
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

  it('protects /clicker with passwordGuard when remote password is configured', async () => {
    mockConfigs.remote = 'secret'
    const { default: setupRoutes } = await import('./routes')
    const routes = setupRoutes()
    const clickerRoute = routes.find(r => r.name === 'clicker')
    const guard = clickerRoute?.beforeEnter as (to: any) => any

    expect(guard({
      query: { password: 'secret' },
      params: {},
    })).toBe(true)

    vi.stubGlobal('prompt', vi.fn(() => 'wrong'))
    expect(guard({ query: {}, params: {} })).toEqual({ path: '' })

    vi.stubGlobal('prompt', vi.fn(() => 'secret'))
    expect(guard({ query: {}, params: {} })).toBe(true)
  })
})
