import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createInput, type Button, type Report } from '../components/dsi/input'

test('the newest handler that takes a press answers it, and the listeners hear its report', () => {
  const input = createInput()
  const asked: string[] = []
  input.handle(b => (asked.push(`old ${b}`), b === 'a' ? 'pressed' : null))
  input.handle(b => (asked.push(`new ${b}`), b === 'down' ? 'end' : null))
  const heard: [Button, Report][] = []
  input.onInput((b, r) => heard.push([b, r]))

  assert.equal(input.press('down'), 'end')
  assert.equal(input.press('a'), 'pressed')
  assert.deepEqual(asked, ['new down', 'new a', 'old a'])
  assert.deepEqual(heard, [['down', 'end'], ['a', 'pressed']])
})

test('a press nobody takes reports nothing, and a removed handler is not asked', () => {
  const input = createInput()
  const off = input.handle(() => 'moved')
  const heard: Report[] = []
  input.onInput((_b, r) => heard.push(r))
  off()
  assert.equal(input.press('left'), null)
  assert.deepEqual(heard, [])
})

test('a handler that swaps the screens mid-press does not upset the press', () => {
  const input = createInput()
  let off = () => {}
  off = input.handle(() => {
    off()
    input.handle(() => 'moved')
    return 'pressed'
  })
  assert.equal(input.press('a'), 'pressed')
  assert.equal(input.press('right'), 'moved')
})
