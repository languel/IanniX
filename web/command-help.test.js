import test from 'node:test'
import assert from 'node:assert/strict'
import { commands, descriptions, historyFor, snippet, preview, exampleLine } from './command-help.js'

test('every editor completion has a Helper description', () => {
  for (const name of Object.keys(commands)) assert.ok(descriptions[name], name)
})

test('history groups repeated values but preserves distinct points, parameters and objects', () => {
  const lines = [
    'setPointAt 1 0 1 1',
    'setPointAt 1 0 2 2',
    'setPointAt 1 1 2 2',
    'setEquationParam 2 a 1',
    'setEquationParam 2 b 2',
    'setPos 3 0 0',
    'setPos 4 0 0',
  ]
  const items = historyFor([], lines)
  assert.deepEqual(
    items.map((item) => item.line),
    lines.slice(1),
  )
  const updates = Array.from({ length: 12 }, (_, i) => 'add trigger ' + i)
  assert.deepEqual(
    historyFor(items, updates).map((item) => item.line),
    updates.slice(-10),
  )
})

test('clipboard snippets preserve quoted labels, point indices and the selected OSC port', () => {
  const line = 'setLabel 4 "two words"'
  assert.equal(JSON.parse(snippet(line, 'JavaScript').slice(4, -2)), line)
  assert.equal(snippet(line, 'Message'), line)
  const patch = JSON.parse(snippet('setPointAt 5 2 3 4 0', 'Max', 9123))
  assert.equal(patch.boxes[1].box.text, '/iannix/setPointAt 5 2 $1 4 0')
  assert.equal(patch.boxes[2].box.text, 'udpsend 127.0.0.1 9123')
  assert.equal(patch.lines.length, 2)
  assert.equal(snippet('setPos 4 0.5 -2', 'Processing'), 'iannix.send("setPos", 4f, 0.5f, -2f);')
  assert.match(snippet('add trigger 5', 'Processing'), /msg.add\("trigger"\)/)
})

test('every command has a JavaScript example and Max message preview', () => {
  for (const name of Object.keys(commands)) {
    const line = exampleLine(name)
    assert.equal(line.split(' ')[0], name)
    assert.ok(!line.includes('undefined'))
    assert.equal(preview(line, 'JavaScript'), 'run(' + JSON.stringify(line) + ');')
    assert.ok(preview(line, 'Max').startsWith('/iannix/' + name))
  }
})
