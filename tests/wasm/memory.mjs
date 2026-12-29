import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'

export async function monitor(program, pid, run) {
  const child = spawn(program, [String(pid)], { stdio: ['pipe', 'pipe', 'inherit'] })
  const closed = once(child, 'close')
  const rows = []
  const lines = createInterface({ input: child.stdout })
  lines.on('line', (line) => rows.push(line.split(' ').map(Number)))
  try {
    for (let retry = 0; retry < 100 && rows.length < 12; retry++) await wait(25)
    assert.ok(rows.length >= 5 && rows.every((r) => r[2] > 1), '无法采集 Chrome 子树')
    const baseline = rows
      .slice(-5)
      .map((r) => r[1])
      .sort((a, b) => a - b)[2]
    const peak = () => Math.max(...rows.map((r) => r[1]))
    const phases = []
    const output = await run(async (fn) => {
      const offset = rows.length
      const result = await fn()
      await wait(40)
      const batch = rows.slice(offset)
      assert.ok(batch.length)
      phases.push({ peak: Math.max(...batch.map((r) => r[1])), end: batch.at(-1)[1] })
      return result
    })
    await wait(250)
    const max = peak()
    return {
      output,
      memory: {
        baseline,
        peak: max,
        delta: max - baseline,
        end: rows.at(-1)[1],
        samples: rows.length,
        processes: Math.max(...rows.map((r) => r[2])),
        maxGapMs: Math.max(...rows.slice(1).map((r, i) => r[0] - rows[i][0])) / 1e6,
        phases,
      },
    }
  } finally {
    child.stdin.end()
    const [code] = await closed
    assert.equal(code, 0)
  }
}
