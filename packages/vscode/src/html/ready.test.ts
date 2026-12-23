import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { generateReadyHtml } from './ready'

function preview() {
  const html = generateReadyHtml('http://LOCALHOST:3030', 'overview', true, 3)
  const frame = {
    postMessage: vi.fn(),
  }
  const host = {
    postMessage: vi.fn(),
  }
  const addEventListener = vi.fn()
  runInNewContext(html.split('<script>')[1].split('</script>')[0], {
    URL,
    window: { addEventListener },
    document: {
      getElementById: () => ({ contentWindow: frame }),
    },
    acquireVsCodeApi: () => host,
  })
  return { frame, host, receive: addEventListener.mock.calls[0][1] }
}

describe('preview bridge', () => {
  const origin = 'http://localhost:3030'
  it('accepts only the preview window at the configured origin', () => {
    const { frame, host, receive } = preview()
    const data = { target: 'slidev', type: 'overview-scroll', no: 3 }
    receive({ data, source: {}, origin })
    receive({ data, source: frame, origin: 'http://localhost:3031' })
    receive({ data, source: null, origin })
    expect(host.postMessage).not.toHaveBeenCalled()
    receive({ data, source: frame, origin })
    expect(host.postMessage).toHaveBeenCalledWith(data)
    const state = {
      target: 'slidev',
      clientId: '42',
      navState: { no: 3 },
    }
    receive({ data: state, source: frame, origin })
    expect(host.postMessage).toHaveBeenCalledWith({ ...state, type: 'update-state' })
  })

  it('sends editor navigation only to the exact origin', () => {
    const { frame, receive } = preview()
    const data = {
      target: 'slidev',
      sender: 'vscode',
      type: 'navigate',
      no: 3,
    }
    receive({ data, source: frame, origin })
    receive({ data, source: {}, origin })
    expect(frame.postMessage).not.toHaveBeenCalled()
    receive({ data, source: null, origin: '' })
    expect(frame.postMessage).toHaveBeenCalledWith(data, origin)
  })
})
