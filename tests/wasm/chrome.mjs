import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// DevTools 只走子进程管道，无监听端口，使用独立临时配置。
export async function inChrome(run, serve) {
  const dir = await mkdtemp(join(tmpdir(), 'm13-'))

  const chrome = spawn(
    process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    [
      '--headless',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--remote-debugging-pipe',
      '--user-data-dir=' + dir,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  )
  const exited = once(chrome, 'exit')
  let index = 0,
    buffer = ''
  const pending = new Map()
  chrome.stdio[4].setEncoding('utf8').on('data', (chunk) => {
    const messages = (buffer + chunk).split('\0')
    buffer = messages.pop()
    for (const message of messages) {
      const { id, error, result, method, params, sessionId } = JSON.parse(message)
      if (method === 'Fetch.requestPaused') {
        const response = serve?.(new URL(params.request.url))
        void call(
          'Fetch.fulfillRequest',
          {
            requestId: params.requestId,
            responseCode: response?.status ?? 200,
            responseHeaders: [{ name: 'Content-Type', value: response?.type ?? 'text/html' }],
            body: Buffer.from(response?.body ?? '<!doctype html><title>M13</title>').toString(
              'base64',
            ),
          },
          sessionId,
        )
      }
      if (!pending.has(id)) continue
      const { resolve, reject } = pending.get(id)
      pending.delete(id)
      if (error) reject(Error(error.message))
      else resolve(result)
    }
  })
  chrome.stdio[4].on('end', () => {
    for (const { reject } of pending.values()) reject(Error('Chrome 已退出'))
  })
  function call(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++index
      pending.set(id, { resolve, reject })
      chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
    })
  }
  try {
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await call(
        'Runtime.evaluate',
        { expression, returnByValue: true, awaitPromise: true },
        sessionId,
      )
      if (exceptionDetails)
        throw Error(exceptionDetails.exception?.description || exceptionDetails.text)
      return result.value
    }
    await call('Fetch.enable', {}, sessionId)
    await call('Page.navigate', { url: 'https://m13.test/' }, sessionId)
    for (let i = 0; i < 100; i++) {
      await new Promise((resolve) => setTimeout(resolve, 30))
      if (await evaluate("document.title==='M13' && document.readyState==='complete'"))
        return await run(evaluate, {
          pid: chrome.pid,
          cdp: (name, params = {}) => call(name, params, sessionId),
          select: async (files) => {
            await evaluate("document.body.innerHTML='<input type=file multiple>'")
            const { root } = await call('DOM.getDocument', {}, sessionId)
            const { nodeId } = await call(
              'DOM.querySelector',
              { nodeId: root.nodeId, selector: 'input' },
              sessionId,
            )
            await call('DOM.setFileInputFiles', { nodeId, files }, sessionId)
          },
        })
    }
    throw Error('页面加载超时')
  } finally {
    await call('Browser.close').catch(() => chrome.kill())
    await exited
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  }
}
