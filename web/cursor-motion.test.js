import test from 'node:test'
import assert from 'node:assert/strict'
import { parse } from './script.js'
import { prepare, position } from './engine.js'
import { frameTime } from './timing.js'

function reader(commands, pattern = '1 0') {
  return prepare(
    parse([
      'add curve 1',
      ...commands,
      'add cursor 2',
      'setCurve current 1',
      'setSpeed current auto 10',
      'setPattern current 0 0 ' + pattern,
    ]),
  ).cursors[0]
}
const arch = [
  'setSmoothPointAt current 0 0 0',
  'setSmoothPointAt current 1 2 2',
  'setSmoothPointAt current 2 4 0',
]
for (const [name, commands] of [
  ['smooth arch', arch],
  ['explicit cubic', ['setPointAt current 1 4 0 1 3 -1 3']],
  ['circle', ['setPointsEllipse current 2 2']],
  [
    'sampled equation',
    ['setEquation current cartesian cos(2*PI*t), sin(2*PI*t), 0', 'setEquationNbPoints current 32'],
  ],
]) {
  test(name + ' turns continuously at 60 fps across sample boundaries', () => {
    const c = reader(commands)
    let prev = position(c, 0).tangent
    for (let i = 1; i <= 600; i++) {
      const { normal, tangent } = position(c, i / 60)
      const angle = (prev.angleTo(tangent) * 180) / Math.PI
      assert.ok(angle > 0 && angle < 1, name + ' frame ' + i + ' step ' + angle)
      assert.ok(Math.abs(tangent.dot(normal)) < 1e-10)
      prev = tangent
    }
  })
}
test('loop seams, reverse playback and seeks are independent of prior frames', () => {
  const c = reader(['setPointsEllipse current 2 1'], '1 -1')
  const expected = position(c, 2.3)
  const reversed = position(c, 17.7)
  assert.ok(reversed.reverse)
  assert.ok(reversed.tangent.distanceTo(expected.tangent) < 1e-10)
  assert.ok(position(c, 19.99999).normal.distanceTo(position(c, 20).normal) < 0.0001)
  assert.deepEqual(position(c, 2.3), expected)
})
test('sharp line corners stay sharp', () => {
  const c = reader(['setPointAt current 1 2 0', 'setPointAt current 2 2 2'])
  assert.deepEqual(position(c, 4.999).tangent.toArray(), [1, 0, 0])
  assert.deepEqual(position(c, 5.001).tangent.toArray(), [0, 1, 0])
})
test('resized 3D cubics transform their tangent with their geometry', () => {
  const c = reader(['setPointAt current 1 4 0 2 1 2 1 -1 2 -1', 'setResize current 8 6'])
  const { tangent, normal, binormal } = position(c, 0)
  assert.ok(tangent.distanceTo(tangent.clone().set(2, 8, 1).normalize()) < 1e-10)
  assert.ok(Math.abs(normal.dot(tangent)) < 1e-10)
  assert.ok(Math.abs(binormal.length() - 1) < 1e-10)
})
test('frame sampling removes worker jitter and never projects behind a seek', () => {
  for (const tick of [1010, 1015, 1020]) {
    const time = 3 + ((tick - 1000) * 2) / 1000
    assert.ok(Math.abs(frameTime(time, tick, 1016.67, 2, 1000) - 3.03334) < 1e-10)
  }
  assert.equal(frameTime(4, 1000, 997, 1, 1000), 4)
  assert.equal(frameTime(4, 1000, 1010, 0, 1000), 4)
})
