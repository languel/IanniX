import { position } from './engine.js'
import { defaults } from './messages.js'

export function timeline(score) {
  const id = score.next
  return {
    ids: [String(id), String(id + 1)],
    commands: [
      'add curve ' + id,
      'setPointAt current 0 -5 0',
      'setPointAt current 1 5 0',
      'add cursor ' + (id + 1),
      'setWidth current 5',
      'setCurve current lastCurve',
      'setBoundsSourceMode current 1',
      'setMessage current ' + defaults.curve,
    ],
  }
}
export function createObject(mode, id, start, end, points, auto) {
  const [x, y] = start
  const commands = [
    'add ' + (mode === 'Trigger' ? 'trigger' : 'curve') + ' ' + id,
    'setPos current ' + x + ' ' + y,
  ]
  if (mode === 'Trigger') return commands
  let loop = false
  if (mode === 'Circle') {
    const radius = Math.hypot(end[0] - x, end[1] - y) || 2
    commands.push('setPointsEllipse current ' + radius + ' ' + radius)
    loop = true
  } else if (mode === 'Equation') {
    const z = auto ? '2*param5*cos(8*param4*t*PI)' : '0'
    commands.push(
      'setEquation current cartesian 10*param1*t, sin(param2*20*t*PI)*exp(1-4*param3*t), ' + z,
    )
    for (let i = 1; i <= 5; i++) commands.push('setEquationParam current param' + i + ' 0.5')
  } else {
    if (points.length < 2) return []
    const command = mode === 'Smooth curve' ? 'setSmoothPointAt' : 'setPointAt'
    points.forEach(([a, b], i) =>
      commands.push([command, 'current', i, +(a - x).toFixed(5), +(b - y).toFixed(5), 0].join(' ')),
    )
    loop = points.at(-1)[0] === x && points.at(-1)[1] === y
  }
  if (auto) {
    commands.push('add cursor auto', 'setCurve current ' + id)
    if (loop) commands.push('setPattern current 0 0 1')
  }
  return commands
}
export function enclosed(score, a, b, allowed, time) {
  const inside = (x, y) =>
    x >= Math.min(a[0], b[0]) &&
    x <= Math.max(a[0], b[0]) &&
    y >= Math.min(a[1], b[1]) &&
    y <= Math.max(a[1], b[1])
  const ids = []
  for (const o of score.objects.values()) {
    if (!allowed[o.type]) continue
    if (o.type === 'curve') {
      if (o.path.some((p) => inside(p.x, p.y))) ids.push(o.id)
    } else {
      const [x, y] = o.type === 'cursor' ? position(o, time).point.toArray() : o.pos
      if (inside(x, y)) ids.push(o.id)
    }
  }
  return ids
}
export function withCursors(score, selection) {
  const ids = new Set(selection)
  for (const c of score.cursors) if (ids.has(c.curve)) ids.add(c.id)
  return [...ids].map((id) => score.objects.get(id)).filter(Boolean)
}
export function pointCommand(o, i) {
  const point = o.points[i]
  const xyz = point.length === 7 ? [...point.slice(0, 5), 0, ...point.slice(5), 0] : point
  return [o.smooth ? 'setSmoothPointAt' : 'setPointAt', o.id, i, ...xyz].join(' ')
}
export function duplicate(objects, next, dx = 0.5, dy = -0.5) {
  const commands = []
  const ids = new Map(objects.map((o) => [o.id, String(next++)]))
  for (const o of objects
    .slice()
    .sort((a, b) => Number(a.type === 'cursor') - Number(b.type === 'cursor'))) {
    commands.push('add ' + o.type + ' ' + ids.get(o.id))
    const [x, y, z] = o.pos
    commands.push('setPos current ' + [x + dx, y + dy, z].join(' '))
    for (const k of ['label', 'group', 'size', 'message', 'texture', 'triggeroff', 'fire', 'interval']) {
      if (o[k] !== undefined)
        commands.push('set' + (k === 'interval' ? 'MessageInterval' : k) + ' current ' + o[k])
    }
    if (!o.active) commands.push('setActive current 0')
    for (const [key, cmd] of [
      ['color', 'ColorActive'],
      ['inactive', 'ColorInactive'],
      ['multiply', 'ColorMultiply'],
      ['inactiveTexture', 'TextureInactive'],
      ['mute', 'Mute'],
      ['solo', 'Solo'],
    ]) {
      const v = o[key]
      if (v !== undefined)
        commands.push(
          'set' +
            cmd +
            ' current ' +
            (Array.isArray(v) ? v.join(' ') : typeof v === 'boolean' ? Number(v) : v),
        )
    }
    if (o.type === 'curve') {
      if (o.ellipse) commands.push('setPointsEllipse current ' + o.ellipse.join(' '))
      else if (o.equation) {
        commands.push('setEquation current ' + (o.polar ? 'polar ' : 'cartesian ') + o.equation)
        for (const [k, v] of Object.entries(o.params))
          commands.push('setEquationParam current ' + k + ' ' + v)
        if (o.samples) commands.push('setEquationNbPoints current ' + o.samples)
      } else o.points.forEach((_, i) => commands.push(pointCommand({ ...o, id: 'current' }, i)))
    } else if (o.type === 'cursor') {
      commands.push(
        'setCurve current ' + (ids.get(o.curve) ?? o.curve),
        'setPattern current ' + (o.easing || 0) + ' 0 ' + o.pattern.join(' '),
        'setSpeed current ' + (o.auto ? 'auto ' : '') + o.speed,
        'setSpeedF current ' + o.factor,
        'setWidth current ' + o.width,
        'setDepth current ' + o.depth,
      )
      for (const k of ['boundssource', 'boundstarget', 'boundssourcemode', 'offset'])
        if (o[k])
          commands.push(
            'set' + k + ' current ' + o[k].map((n) => (Number.isNaN(n) ? 'end' : n)).join(' '),
          )
    }
  }
  return { ids: [...ids.values()], commands }
}

// Walk the prepared distance table once, including both endpoints.
export function resampleCurve(curve, count, mode) {
  if (!Number.isInteger(count) || count < 2 || count > 32767 || !curve.length)
    throw Error('Choose 2–32767 points on a nonempty curve.')
  const triggers = mode === 'Triggers'
  const result = triggers ? [] : ['setPointsLines ' + curve.id + ' 1']
  let j = 1
  for (let i = 0; i < count; i++) {
    const d = (curve.length * i) / (count - 1)
    while (j < curve.dist.length - 1 && curve.dist[j] < d) j++
    const a = curve.dist[j - 1]
    const point = curve.path[j - 1].clone().lerp(curve.path[j], (d - a) / (curve.dist[j] - a || 1))
    const xyz = point.toArray().map((v, k) => +(v - (triggers ? 0 : curve.pos[k])).toFixed(6))
    if (triggers) result.push('add trigger auto', 'setPos current ' + xyz.join(' '))
    else
      result.push([mode === 'Smooth' ? 'setSmoothPointAt' : 'setPointAt', curve.id, i, ...xyz].join(' '))
  }
  return result
}
