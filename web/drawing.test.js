import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createObject } from './editing.js'
import { parse, execute } from './script.js'
import { prepare } from './engine.js'
import { append, empty } from './document.js'
import { addPoint, nextPoint, smoothHandles } from './drawing.js'
import { rgba } from './colors.js'
const points = [
  [2, 1],
  [4, 3],
  [5, 1],
  [7, 2],
]
const draw = (mode, auto = false, path = points) =>
  createObject(mode, '1', path[0], path.at(-1), path, auto)

test('a single click cannot produce a phantom line or reader', () => {
  for (const mode of ['Straight curve', 'Smooth curve']) assert.deepEqual(draw(mode, true, [[4, 3]]), [])
})
test('successive corners survive a script export as one plain curve', async () => {
  const commands = draw('Straight curve')
  const library = readFileSync('../Tools/JavaScript Library.js', 'utf8')
  const s = prepare((await execute(library, append(empty, commands))).score)
  assert.equal(s.objects.size, 1)
  const [c] = s.curves
  assert.deepEqual(
    c.path.map((p) => [p.x, p.y]),
    points,
  )
  assert.deepEqual(rgba(c, s.colors, false), [115, 159, 89, 255])
})
test('smooth handles use native fifths and interpolate every knot', () => {
  const s = prepare(parse(draw('Smooth curve', true)))
  const [curve] = s.curves
  assert.equal(s.cursors.length, 1)
  assert.equal(s.cursors[0].track, curve)
  assert.equal(s.cursors[0].repeat, false)
  assert.deepEqual(smoothHandles(points)[1], [0.6, 0])
  assert.deepEqual(
    curve.path[8].toArray().map((x) => +x.toFixed(3)),
    [2.925, 2.15, 0],
  )
  points.forEach(([x, y], i) => assert.deepEqual(curve.path[16 * i].toArray(), [x, y, 0]))
})
test('near-origin closure snaps to the first knot and wraps both handles', () => {
  const path = points.slice()
  const near = [2.3, 1.2]
  assert.equal(nextPoint(path, near, 100), near)
  addPoint(path, nextPoint(path, near, 200))
  assert.equal(path.at(-1), path[0])
  const handles = smoothHandles(path)
  assert.deepEqual(handles[0], handles.at(-1))
  assert.deepEqual(handles[0], [-0.6, 0.2])
  assert.ok(prepare(parse(draw('Smooth curve', true, path))).cursors[0].repeat)
})
test('freehand sampling ignores duplicate or sub-threshold samples', () => {
  const samples = []
  for (const p of [
    [0, 0],
    [0, 0],
    [0.01, 0],
    [1, 0],
    [1, 1],
  ])
    addPoint(samples, p, 0.02)
  assert.deepEqual(samples, [
    [0, 0],
    [1, 0],
    [1, 1],
  ])
})
test('equation presets retain desktop XY decay and optional cursor Z motion', () => {
  for (const auto of [false, true]) {
    const s = prepare(parse(createObject('Equation', '1', [0, 0], null, [], auto)))
    const [c] = s.curves
    assert.equal(s.cursors.length, Number(auto))
    assert.equal(c.path.at(-1).x, 5)
    assert.equal(c.path[0].z, auto ? 1 : 0)
    assert.ok(Math.abs(c.path[128].y - Math.exp(0.5)) < 1e-6)
  }
})
