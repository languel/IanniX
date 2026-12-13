import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { defaultColors, defaultTextures, textureBox, textureRect } from './resources.js'
import { parse } from './script.js'
import { prepare } from './engine.js'
import { change } from './changes.js'
import { resampleCurve } from './editing.js'

test('the browser starts with all native document palette entries and texture slots', () => {
  const source = readFileSync('../objects/nxdocument.cpp', 'utf8')
  const native = [...source.matchAll(/defaultColors\.insert\("([^"]+)"\s*, QColor\(([^)]+)\)/g)]
  assert.equal(native.length, 34)
  for (const [, name, channels] of native)
    assert.deepEqual(defaultColors.get(name), channels.split(',').map(Number))
  assert.equal(defaultTextures.size, 6)
  const score = parse([])
  assert.equal(score.background, undefined)
  assert.deepEqual(textureRect(score.textures.get('cursor_active').box), [0, 0, 2, 2])
  assert.deepEqual(textureRect(score.textures.get('background').box), [0, 0, 8, 8])
})
test('texture bounds and palette edits survive score commands without changing defaults', () => {
  const rect = [-2, 1, 6, 4],
    box = textureBox(rect)
  const score = change(prepare(parse([])), [
    'registerColor gui_accent 1 2 3 4',
    'registerTexture background ' + box.join(' ') + ' test image.png',
  ])
  assert.deepEqual(textureRect(score.background.box), rect)
  assert.equal(score.background.file, 'test image.png')
  assert.deepEqual(score.colors.get('gui_accent'), [1, 2, 3, 4])
  assert.deepEqual(parse([]).colors.get('gui_accent'), [85, 138, 169, 204])
  assert.equal(change(score, ['registerTexture background']).background, undefined)
})
test('resampling preserves curve identity, position and attached cursor or adds triggers', () => {
  const score = prepare(
    parse(['add curve 1', 'setPos 1 3 2 0', 'setPointsEllipse 1 2 2', 'add cursor 2', 'setCurve 2 1']),
  )
  const curve = score.curves[0]
  const result = change(score, resampleCurve(curve, 17, 'Smooth'))
  assert.equal(result.cursors[0].track, result.curves[0])
  assert.equal(result.curves[0].points.length, 17)
  assert.equal(result.curves[0].ellipse, undefined)
  assert.equal(result.curves[0].smooth, true)
  assert.deepEqual(result.curves[0].path[0].toArray(), [5, 2, 0])
  const triggers = change(score, resampleCurve(curve, 5, 'Triggers'))
  assert.equal(triggers.triggers.length, 5)
  assert.deepEqual(triggers.triggers[0].pos, [5, 2, 0])
  assert.deepEqual(triggers.curves[0].ellipse, [2, 2])
})
