export function install(mode) {
  const now = () => performance.now()
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const q = (s) => document.querySelector(s)
  async function until(test) {
    const t = now()
    while (!test()) {
      if (now() - t > 30000)
        throw Error('等待超时 ' + test.toString() + ' ' + document.body.innerText.slice(0, 180))
      await wait(12)
    }
  }
  if (mode === 'denied') {
    const get = Storage.prototype.getItem
    Storage.prototype.getItem = function (key) {
      if (key === 'siren.experimental.wasmMetadata')
        throw new DOMException('拒绝访问', 'SecurityError')
      return get.call(this, key)
    }
  }
  const meters = { created: 0, closed: 0, parsed: 0, unsupported: 0, errors: 0, writes: 0 }
  meters.encodes = 0
  const toBlob = HTMLCanvasElement.prototype.toBlob
  HTMLCanvasElement.prototype.toBlob = function (...args) {
    if (this.width === 320 && this.height === 320 && args[1] === 'image/jpeg') meters.encodes++
    return toBlob.apply(this, args)
  }
  const encode = HTMLCanvasElement.prototype.toDataURL
  HTMLCanvasElement.prototype.toDataURL = function (...args) {
    if (this.width === 320 && this.height === 320 && args[0] === 'image/jpeg') meters.encodes++
    return encode.apply(this, args)
  }
  const tasks = []
  new PerformanceObserver((list) => tasks.push(...list.getEntries())).observe({ type: 'longtask' })
  window.Worker = class extends window.Worker {
    constructor(...args) {
      if (mode === 'worker-fail') throw Error('模拟 Worker 不可用')
      super(...args)
      meters.created++
      this.addEventListener('message', ({ data }) => {
        if (data.result) meters.parsed++
        else meters.unsupported++
      })
      this.addEventListener('error', () => meters.errors++)
    }
    terminate() {
      meters.closed++
      super.terminate()
    }
  }
  let saved = 0
  const put = IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put = function (...args) {
    if (args[1] === 'library')
      this.transaction.addEventListener('complete', () => {
        saved = now()
        meters.writes++
      })
    return put.apply(this, args)
  }
  window.showDirectoryPicker = async () =>
    (await navigator.storage.getDirectory()).getDirectoryHandle('library')
  function click(label) {
    const b = [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === label)
    if (!b || b.disabled) throw Error('操作不可用 ' + label)
    b.click()
  }
  async function open() {
    await until(() => q('.tabs .tab'))
    click('本地管理')
    await until(() => q('.import-wrap .btn'))
  }
  async function show(count) {
    await until(() => q('.choose') && !q('.scan-toast'))
    const clickTime = now()
    q('.choose').click()
    await until(
      () =>
        (count > 100
          ? q('.detail .row .idx')?.textContent.trim() === '1'
          : document.querySelectorAll('.detail .row').length === count) &&
        Number(getComputedStyle(q('.detail')).opacity) > 0,
    )
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const visible = now()
    if (q('.detail .row').getBoundingClientRect().top >= innerHeight) throw Error('首行不可见')
    return {
      visible,
      select: visible - clickTime,
      mounted: document.querySelectorAll('.detail .row').length,
    }
  }
  async function scan(count, refresh = false) {
    if (!refresh) {
      await open()
      await wait(300)
      click('导入')
      await until(() => q('.import-menu'))
    }
    const before = { ...meters }
    const start = now()
    click(refresh ? '刷新' : '导入文件夹')
    await until(
      () => q('.import-wrap .btn').disabled || q('.scan-toast') || meters.writes > before.writes,
    )
    await until(() => !q('.import-wrap .btn').disabled && q('.choose'))
    const done = now()
    const { visible, select, mounted } = await show(count)
    await until(() => meters.writes > before.writes)
    await wait(100)
    const long = tasks
      .filter((t) => t.startTime >= start && t.startTime < done)
      .map((t) => t.duration)
    const ui = tasks
      .filter((t) => t.startTime >= done && t.startTime < Math.max(visible, saved))
      .map((t) => t.duration)
    return {
      scan: done - start,
      list: visible - start,
      select,
      mounted,
      duringSelect: tasks
        .filter((t) => t.startTime >= visible - select && t.startTime < visible)
        .map((t) => t.duration),
      persist: saved - start,
      long,
      ui,
      ...Object.fromEntries(Object.keys(meters).map((k) => [k, meters[k] - before[k]])),
    }
  }
  async function scroll() {
    const el = q('.detail')
    const max = el.scrollHeight - el.clientHeight
    if (max < 1000) throw Error('滚动距离不足')
    const gaps = []
    await wait(300)
    let start,
      prev,
      peak = 0
    await new Promise((resolve) => {
      function tick(time) {
        start ??= time
        if (prev) gaps.push(time - prev)
        prev = time
        const frac = Math.min(1, (time - start) / 2000)
        el.scrollTop = max * (1 - Math.abs(frac * 2 - 1))
        peak = Math.max(peak, el.scrollTop)
        if (frac < 1) requestAnimationFrame(tick)
        else resolve()
      }
      requestAnimationFrame(tick)
    })
    if (peak < max * 0.9) throw Error('列表未滚动')
    const probes = []
    for (const ratio of [0.5, 1, 0]) {
      el.scrollTop = Math.round(max * ratio)
      await new Promise((ok) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(ok))),
      )
      const box = el.getBoundingClientRect()
      const indices = [...el.querySelectorAll('.row')]
        .filter((row) => {
          const b = row.getBoundingClientRect()
          return b.bottom > box.top && b.top < box.bottom
        })
        .map((row) => Number(row.querySelector('.idx').textContent))
      if (!indices.length || indices.some((v, i) => i && v !== indices[i - 1] + 1))
        throw Error('可见行不连续')
      probes.push([indices[0], indices.at(-1)])
    }
    if (probes[0][0] < 400 || probes[0][0] > 600 || probes[1][1] !== 1000 || probes[2][0] !== 1)
      throw Error('滚动索引不符 ' + JSON.stringify(probes))
    return { probes, fps: (gaps.length * 1000) / (prev - start), maxGap: Math.max(...gaps), peak }
  }
  async function snapshot() {
    function request(r) {
      return new Promise((ok, fail) => {
        r.onsuccess = () => ok(r.result)
        r.onerror = () => fail(r.error)
      })
    }
    const db = await request(indexedDB.open('wmp-db'))
    const data = await request(db.transaction('state').objectStore('state').get('library'))
    db.close()
    const rows = [],
      hashes = new Map()
    for (const t of data.tracks) {
      const url = t.coverUrl
      if (url && !hashes.has(url)) {
        if (!url.startsWith('data:image/jpeg')) throw Error('封面未持久化')
        const img = new Image()
        img.src = url
        await img.decode()
        if (img.width !== 320 || img.height !== 320) throw Error('缩略图尺寸不符')
        hashes.set(
          url,
          new Uint8Array(
            await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url)),
          ).toHex(),
        )
      }
      if (!t.id.startsWith('local:' + data.rootKeys[0]) || !t.id.endsWith(t.nativeId))
        throw Error('歌曲来源不符')
      rows.push({
        ...t,
        id: t.id.slice(('local:' + data.rootKeys[0]).length),
        coverUrl: hashes.get(url),
      })
    }
    return { rows, root: data.rootKeys[0] }
  }
  globalThis.product = {
    scan,
    scroll,
    snapshot,
    restore: async (count) => {
      await open()
      const times = await show(count)
      return {
        ...times,
        paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
      }
    },
  }
}
