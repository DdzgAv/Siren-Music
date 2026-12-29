import test from 'node:test'
import assert from 'node:assert/strict'
import { byteBudget, RANGE_MAX } from './budget.mjs'

test('大文件排队，按申请顺序释放，重复归还不增加额度', async () => {
  const budget = byteBudget(96)
  const first = await budget.acquire(66)
  const events = []
  const second = budget.acquire(62).then((t) => {
    events.push(2)
    return t
  })
  const third = budget.acquire(7).then((t) => {
    events.push(3)
    return t
  })
  await Promise.resolve()
  assert.deepEqual(events, [])
  first.release()
  first.release()
  const tokens = await Promise.all([second, third])
  assert.deepEqual(events, [2, 3])
  assert.equal(budget.used, 69)
  tokens.forEach((t) => t.release())
  assert.equal(budget.used, 0)
})
test('四个窗口预留至多 2 MiB，超限请求不占用预算', async () => {
  const budget = byteBudget(RANGE_MAX * 4)
  assert.throws(() => budget.acquire(RANGE_MAX * 4 + 1), RangeError)
  assert.throws(() => budget.acquire(-1), RangeError)
  const tokens = await Promise.all(Array.from({ length: 4 }, () => budget.acquire(RANGE_MAX)))
  assert.equal(budget.used, 2 ** 21)
  tokens.forEach((t) => t.release())
  assert.equal(budget.used, 0)
})
