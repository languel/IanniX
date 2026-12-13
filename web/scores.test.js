import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { execute } from './script.js'
const read = (p) => readFileSync('../' + p, 'utf8')
const lib = read('Tools/JavaScript Library.js')
for (const name of readdirSync('../Examples').filter((n) => n.endsWith('.iannix')))
  test(name, async () => {
    const { score } = await execute(lib, read('Examples/' + name))
    console.log(name, score.objects.size, score.warnings.slice(0, 5))
    assert.ok(score.objects.size)
  })
import { prepare, crossings, position } from './engine.js'
test('three voices loop, crossings and seeks', async () => {
  const s = prepare((await execute(lib, read('Examples/MIDI - Three voices.iannix'))).score)
  assert.equal(s.cursors.length, 3)
  assert.equal(crossings(s, 0, 4).length, 26)
  assert.equal(crossings(s, 3.99, 4.15).length, 3)
  assert.equal(position(s.cursors[0], 2).point.x, 0)
  assert.equal(crossings(s, 0, 0.125)[0].time, 0.125)
  assert.equal(crossings(s, 0.125, 0.15).length, 0)
})
test('score has no host access', async () => {
  await assert.rejects(execute(lib, 'fetch("/")'), /fetch/)
})
import { parse } from './script.js'
import { append, empty } from './document.js'
import { contours } from './glyphs.js'
import { sampleCurve } from './expressions.js'
test('glyph paths trace closed contours', () => {
  const points = contours([0, 1, 1, 0, 1, 1, 0, 1, 1], 3, 3)
  assert.ok(points.length >= 4)
  assert.ok(points.every(([x, y]) => x >= 1 && y >= 0 && x <= 3 && y <= 3))
})
test('2D Bézier handles, group edits and score round-trip', async () => {
  const s = prepare(
    (
      await execute(
        lib,
        append(empty, [
          'add curve 8',
          'setPointAt current 1 2 0 0 1 0 1',
          'setGroup 8 lines',
          'setPos lines 2 3',
        ]),
      )
    ).score,
  )
  const o = s.curves[0]
  assert.deepEqual(o.path[12].toArray(), [3, 3.75, 0])
})
test('direct equation updates and restricted math expressions', () => {
  const s = parse([
    'add curve 1',
    'setEquation current cartesian t, param*sin(t*PI), 0',
    'setEquationParam 1 param 2',
  ])
  const c = s.objects.get('1')
  assert.equal(c.points[256][1], 2)
  c.params.param = 3
  sampleCurve(c)
  assert.equal(c.points[256][1], 3)
  assert.throws(() => parse(['add curve 1', 'setEquation current cartesian globalThis.fetch(0),t,0']))
})
test('one-shot default, alternating speed, easing and offsets', () => {
  const s = prepare(
    parse([
      'add curve 1',
      'setPointAt current 1 4 0',
      'add cursor 2',
      'setCurve current 1',
      'add trigger 3',
      'setPos current 1 0',
    ]),
  )
  const c = s.cursors[0]
  assert.equal(position(c, 6).point.x, 4)
  assert.equal(crossings(s, 0, 12).length, 1)
  c.pattern = [1, -2]
  prepare(s)
  assert.equal(position(c, 5).point.x, 2)
  assert.deepEqual(
    crossings(s, 0, 7).map((e) => e.time),
    [1, 5.5, 7],
  )
  c.easing = 1
  prepare(s)
  assert.equal(position(c, 2).point.x, 1)
  c.easing = 0
  c.offset = [0, 1, 3]
  prepare(s)
  assert.equal(position(c, 0.5).point.x, 1.5)
})
import { Messages, values } from './messages.js'
import { AudioPreview } from './audio.js'
test('bound mapping, direct control, and numeric MIDI output', () => {
  const s = prepare(
    parse([
      'add curve 1',
      'setPointAt current 1 4 0',
      'add cursor 2',
      'setCurve current 1',
      'setBoundsSource current 0 4 -1 1',
      'setMessage current 10, direct:// rotate 0 0 {cursor_time / 4 * 360}',
      'add trigger 3',
      'setPos current 1 0',
    ]),
  )
  const env = values(s, s.cursors[0], 1, s.triggers[0])
  assert.equal(env.trigger_value_x, 0.25)
  assert.equal(env.trigger_value_y, 0.5)
  const calls = [],
    audio = new AudioPreview()
  audio.output = { send: (m) => calls.push(m) }
  const messages = new Messages((url, args) => {
    if (url.startsWith('midi://')) audio.message(url, args)
  })
  messages.attach(s)
  messages.advance(0, 1)
  assert.deepEqual(s.view.rotate, [0, 0, 90])
  assert.deepEqual(calls, [
    [144, 63, 31],
    [128, 63, 0],
  ])
})
test('script-driven equation changes during playback', async () => {
  const s = prepare((await execute(lib, read('Examples/Curve 3D equations.iannix'))).score)
  const m = new Messages(() => {})
  m.attach(s)
  assert.equal(m.advance(0, 1), true)
  assert.ok(s.curves.every((o) => Number.isFinite(o.length)))
})
import { createSession } from './script.js'
import { serialize } from './document.js'
import { decodeMidi } from './midi.js'
test('stable random construction and native add/get command return values', async () => {
  const source =
    'function makeWithScript(){var id=run("add curve 44");run("setSize "+id+" 2");var next=run("add trigger auto");run("setPos "+next+" "+random(0,1)+" "+run("setSize "+id))}'
  const { score } = await execute(lib, source, {}, 123)
  const { score: again } = await execute(lib, append(source, ['setLabel 45 Hi']), {}, 123)
  assert.equal(score.objects.get('45').pos[1], 2)
  assert.deepEqual(score.objects.get('45').pos, again.objects.get('45').pos)
})
test('MIDI callbacks keep score script state', async () => {
  const session = await createSession(lib, read('Examples/Smooth 3D curves.iannix'))
  try {
    const commands = session.incoming(['midi', 'test', 0, ...decodeMidi([176, 31, 127])])
    assert.ok(commands.some((c) => c.startsWith('rotate 180')))
    assert.ok(
      session
        .incoming(['midi', 'test', 0, ...decodeMidi([176, 32, 0])])
        .some((c) => c.startsWith('rotate 180 -180')),
    )
  } finally {
    session.dispose()
  }
})
test('mixer and parameter overrides survive score export', async () => {
  const a = new AudioPreview()
  a.channels[0].solo = true
  a.channels[1].level = 57
  a.reverb = 72
  const mix = a.serialize()
  const source = serialize({ source: read('Examples/Torus.iannix'), mix, values: { circleMax: 6 } })
  const result = await execute(lib, source)
  assert.equal(result.mixer, mix)
  assert.equal(result.score.objects.size, 12)
})
import { defaults } from './messages.js'
test('timeline emits curve contacts with normalized coordinates', () => {
  const s = prepare(
    parse([
      'add curve 1',
      'setPointAt current 1 10 0',
      'add cursor 2',
      'setCurve current 1',
      'setWidth current 5',
      'setBoundsSource current 0 10 -5 5',
      'setMessage current ' + defaults.curve,
      'add curve 3',
      'setPointAt current 1 10 2',
      'add curve 4',
      'setPos current 0 5',
      'setPointAt current 1 10 0',
    ]),
  )
  const packets = []
  const m = new Messages((url, args) => {
    if (url.startsWith('osc:')) packets.push(args)
  })
  m.attach(s)
  m.advance(0, 5)
  assert.equal(packets.length, 1)
  assert.deepEqual(packets[0].slice(0, 4), [3, '', 0.5, 0.6])
  assert.deepEqual(packets[0].slice(-3), [5, 1, 0])
})
test('score errors report original lines', async () => {
  await assert.rejects(execute(lib, 'function makeWithScript(){\n missingCommand()\n}'), /Line 2/)
  await assert.rejects(execute(lib, 'function makeWithScript(){\n var t=;\n}'), /Line 2/)
})
import { pathPoints } from './vector.js'
test('SVG absolute, relative, quadratic, arc and closing segments', () => {
  const pts = pathPoints('M0 0h10v10q-5 10 -10 0z', 0.5)
  assert.deepEqual(pts[1], [5, -0, 0])
  assert.deepEqual(pts[2], [5, -5, 0])
  assert.equal(pts[3].length, 9)
  assert.deepEqual(pts.at(-1), pts[0])
  assert.ok(pathPoints('M0 0A2 2 0 0 0 4 0').length > 2)
})

import { rgba } from './colors.js'
test('registered and theme colors, HSV, inactive color and alpha multiplication', () => {
  const s = parse([
    'add curve 1',
    'setColorActive current _voice',
    'registerColorHue darktheme_voice 120 255 200 128',
    'setColorInactiveHue current 240 255 255 60',
    'setColorMultiply current 255 255 128 255',
  ])
  const o = s.objects.get('1')
  assert.deepEqual(rgba(o, s.colors, true), [0, 200, 0, 128])
  o.active = false
  assert.deepEqual(rgba(o, s.colors, true), [0, 0, 128, 60])
})

test('direct group camera transforms leave global view untouched', async () => {
  const { direct } = await import('./messages.js')
  const s = parse(['rotate 1 2 3', 'zoom pulsar 2'])
  direct(s, 'rotate', ['pulsar', 0, -70, 15])
  assert.deepEqual(s.groups.get('pulsar'), { rotate: [0, -70, 15], zoom: 2 })
  assert.deepEqual(s.view.rotate, [1, 2, 3])
})

test('cursor local seek, loop number, distance and message deltas', () => {
  const s = prepare(
    parse([
      'add curve 1',
      'setPointAt current 1 4 0',
      'add cursor 2',
      'setCurve current 1',
      'setTimePercent current 0.5',
      'setPattern current 0 0 1',
      'setMessage current 1, osc://ip_out:port_out/d cursor_xPos_delta cursor_time_delta cursor_nb_loop curve_id cursor_message_id',
    ]),
  )
  const c = s.cursors[0]
  assert.equal(position(c, 0).point.x, 2)
  const records = []
  const m = new Messages((url, args) => records.push(args))
  m.attach(s)
  m.advance(0, 0.25)
  m.advance(0.25, 1)
  m.advance(1, 2.5)
  assert.deepEqual(records[1], [0.75, 0.75, 0, 1, 1])
  assert.equal(records[2][2], 1)
})
test('trigger gates emit 127 then 0 and reset cancels pending releases', async () => {
  const s = prepare(
    parse([
      'add trigger 1',
      'setTriggerOff current 0.012',
      'setMessage current 1, serial:// gate trigger_value trigger_message_id',
    ]),
  )
  const records = []
  const m = new Messages((url, args) => records.push(args))
  m.attach(s)
  m.trigger(s.triggers[0], 0)
  await new Promise((resolve) => setTimeout(resolve, 24))
  assert.deepEqual(records, [
    ['gate', 127, 0],
    ['gate', 0, 1],
  ])
  m.trigger(s.triggers[0], 1)
  m.reset()
  await new Promise((resolve) => setTimeout(resolve, 24))
  assert.equal(records.length, 3)
})
test('score transport actions are ordered and separate from score edits', () => {
  const s = parse([
    'add trigger 1',
    'goto 4',
    'trig current',
    'play 2',
    'sendMessage serial:// note 9',
    'stop',
  ])
  assert.deepEqual(s.actions, [
    ['goto', '4'],
    ['trig', '1'],
    ['play', '2'],
    ['sendmessage', 'serial://', 'note', '9'],
    ['stop', undefined],
  ])
})
import { change, record } from './changes.js'
test('live edits persist across file reopen without recording transport or replaying a trigger', async () => {
  let source = empty
  let s = prepare(parse([]))
  for (const command of [
    'add curve 1',
    'setPointAt current 1 3 0',
    'setPos 1 1 0',
    'setPos 1 -1.5 0',
    'add cursor 2',
    'setCurve 2 1',
    'goto 1.5',
    'trig 1',
  ]) {
    s = change(s, [command])
    source = record(source, [command])
  }
  assert.equal(source.match(/setPos/g).length, 1)
  assert.doesNotMatch(source, /trig 1|goto 1.5/)
  const restored = prepare((await execute(lib, source)).score)
  assert.equal(restored.objects.size, 2)
  assert.deepEqual(position(restored.cursors[0], 1.5).point.toArray(), [0, 0, 0])
  assert.throws(() => change(s, ['setPos 1 nope 1']), /Invalid value/)
  assert.deepEqual(s.objects.get('1').pos, [-1.5, 0, 0])
})

test('lastCurve aliases and shifted points preserve native command targeting', () => {
  const s = parse([
    'add curve 1',
    'setPointAt current 1 2 1',
    'setPointAt current 2 4 2',
    'setPointAt current 3 7 2',
    'add cursor 2',
    'setCurve current lastcurve',
    'shiftPoints lastCurve 1 1',
  ])
  assert.deepEqual(s.objects.get('1').points, [
    [0, 0, 0],
    [2, 1, 0],
    [5, 1, 0],
  ])
  assert.equal(s.objects.get('2').curve, '1')
})
