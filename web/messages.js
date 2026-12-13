import { format } from './timing.js'
import { expression, sampleCurve } from './expressions.js'
import { position, crossings, prepare, collisions } from './engine.js'
export const defaults = {
  curve:
    '20, osc://ip_out:port_out/curve collision_curve_id collision_curve_group_id collision_value_x collision_value_y collision_value_z collision_xPos collision_yPos collision_zPos, tcp:// curve collision_curve_id collision_curve_group_id collision_value_x collision_value_y collision_value_z collision_xPos collision_yPos collision_zPos',
  cursor:
    '20, osc://ip_out:port_out/cursor cursor_id cursor_group_id cursor_value_x cursor_value_y cursor_value_z cursor_xPos cursor_yPos cursor_zPos, tcp:// cursor cursor_id cursor_group_id cursor_value_x cursor_value_y cursor_value_z cursor_xPos cursor_yPos cursor_zPos',
  trigger:
    '1, osc://ip_out:port_out/trigger trigger_id trigger_group_id trigger_value_x trigger_value_y trigger_value_z trigger_xPos trigger_yPos trigger_zPos cursor_id cursor_group_id, midi://midi_out/notef 1 trigger_value_y trigger_value_x trigger_duration, tcp:// trigger trigger_id trigger_group_id trigger_value_x trigger_value_y trigger_value_z trigger_xPos trigger_yPos trigger_zPos cursor_id cursor_group_id',
  transport:
    '0, osc://ip_out:port_out/transport status global_time global_time_verbose nb_triggers nb_cursors nb_curves, tcp:// transport status nb_triggers nb_cursors nb_curves',
}
function typed(token) {
  return token !== '' && Number.isFinite(+token) ? +token : token
}
export function compilePattern(pattern) {
  const tokens = pattern.match(/\{[^}]*\}|,|[^\s,{}]+/g) || []
  const ms = Number(tokens.shift())
  const actions = []
  let action
  for (const token of tokens) {
    if (token === ',') {
      action = null
      continue
    }
    if (!action) {
      action = { url: token, values: [], names: [] }
      actions.push(action)
      continue
    }
    action.names.push(token)
    if (token.startsWith('{')) action.values.push(expression(token.slice(1, -1))[0])
    else action.values.push((env) => (Object.hasOwn(env, token) ? env[token] : typed(token)))
  }
  return { ms, actions }
}
function globalValues(score, time) {
  return {
    global_time: time,
    global_time_verbose: format(time),
    timetag: Date.now(),
    nb_triggers: score.triggers.length,
    nb_cursors: score.cursors.length,
    nb_curves: score.curves.length,
  }
}
export function values(score, c, time, t, contact) {
  const state = position(c, time)
  const env = globalValues(score, time)
  const source = c.bounds ?? [-10, 10, -10, 10, -10, 10]
  const target = c.boundstarget ?? [0, 1, 0, 1, 0, 1]
  function add(o, p, prefix) {
    env[prefix + '_id'] = typed(o.id)
    env[prefix + '_group_id'] = o.group ?? ''
    env[prefix + '_label'] = o.label ?? ''
    for (let i = 0; i < 3; i++) {
      const axis = 'xyz'[i],
        lo = source[2 * i] ?? 0,
        hi = source[2 * i + 1] ?? 0
      const a = target[2 * i] ?? 0,
        b = target[2 * i + 1] ?? 0
      env[prefix + '_' + axis + 'Pos'] = p[i]
      env[prefix + '_value_' + axis] = a + ((p[i] - lo) / (hi - lo || 0.0001)) * (b - a)
    }
  }
  if (contact) {
    add(contact.curve, contact.point.toArray(), 'collision')
    add(contact.curve, contact.curve.pos, 'collision_curve')
    env.collision_distance = state.point.distanceTo(contact.point)
  }
  if (c.track) add(c.track, c.track.pos, 'curve')
  add(c, state.point.toArray(), 'cursor')
  const aed = (x, y, z) => {
    const d = Math.hypot(x, y, z)
    return [
      x && y ? ((Math.atan2(y, x) * 180) / Math.PI + 270) % 360 : 0,
      z && d ? (Math.atan2(z, d) * 180) / Math.PI : 0,
      d,
    ]
  }
  const absolute = aed(...state.point.toArray()),
    relative = aed(env.cursor_value_x, env.cursor_value_y, env.cursor_value_z)
  for (let i = 0; i < 3; i++) {
    env['cursor_' + 'aed'[i] + 'Pos'] = absolute[i]
    env['cursor_value_' + 'aed'[i]] = relative[i]
    env['cursor_s' + 'xyz'[i] + 'Pos'] = 0
    env['cursor_value_s' + 'xyz'[i]] = 0
  }
  env.cursor_nb_loop = state.loop ?? 0
  env.cursor_message_id = c.messageId ?? 0
  env.cursor_time_percent = state.fraction ?? 0
  env.cursor_time = (state.fraction ?? 0) * (c.track?.length || 0)
  env.cursor_angle = (Math.atan2(-state.normal.x, state.normal.y) * 180) / Math.PI
  if (t) {
    add(t, t.pos, 'trigger')
    env.trigger_value = 127
    env.trigger_message_id = t.messageId ?? 0
    const delta = state.point
      .clone()
      .set(...t.pos)
      .sub(state.point)
    env.trigger_distance = delta.length()
    env.trigger_side = Number(delta.dot(state.normal) > 0)
    env.trigger_duration = t.triggeroff ?? 1
  }
  return env
}

export function direct(score, cmd, args) {
  const [id, key, value] = args
  if (['rotate', 'center', 'zoom'].includes(cmd)) {
    const n = cmd === 'zoom' ? 1 : 3
    const vals = args.slice(-n).map(Number)
    if (vals.length !== n || !vals.every(Number.isFinite)) return false
    const value = n === 1 ? vals[0] : vals
    if (args.length === n) score.view[cmd] = value
    else {
      const name = String(args[0])
      const group = score.groups.get(name) ?? {}
      group[cmd] = value
      score.groups.set(name, group)
    }
    return false
  }
  const o = score.objects.get(String(id))
  if (!o) return false
  switch (cmd.toLowerCase()) {
    case 'setequationparam':
      if (!o.equation || !Number.isFinite(value) || !/^\w+$/.test(key) || o.params[key] === value)
        return false
      o.params[key] = value
      sampleCurve(o)
      return true
    case 'setresize':
      if (!o.bounds || ![key, value].every(Number.isFinite)) return false
      o.resize = [key, value]
      return true
    case 'setpos':
      if (![key, value].every(Number.isFinite)) return false
      o.pos = [key, value, Number(args[3]) || 0]
      return true
    case 'setspeedf':
      if (!Number.isFinite(key)) return false
      o.factor = key
      return true
    case 'setactive':
      o.active = !!key
      return true
  }
  return false
}
export class Messages {
  constructor(output) {
    this.output = output
  }
  reset() {
    for (const timer of this.releases?.values() ?? []) clearTimeout(timer)
    this.releases = new Map()
    this.previous = new Map()
    this.last = new Map()
  }
  emit(owner, env) {
    if (owner.type === 'cursor') {
      const previous = this.previous.get(owner)
      for (const key of Object.keys(env)) {
        if (key.startsWith('cursor_') && typeof env[key] === 'number')
          env[key + '_delta'] = env[key] - (previous?.[key] ?? 0)
      }
      this.previous.set(owner, env)
    }
    if (owner.type) owner.messageId = (owner.messageId ?? 0) + 1
    const { actions } = owner.patterns
    for (const { url, values, names } of actions) {
      const args = values.map((f) => f(env))
      if (url === 'direct://') {
        if (direct(this.score, String(args[0]), args.slice(1))) this.changed = true
      } else this.output(url, args, env.global_time, names)
    }
  }
  attach(score) {
    this.score = score
    this.reset()
    this.hasSolo = [...score.objects.values()].some((o) => o.solo)
    for (const o of [...score.cursors, ...score.triggers]) {
      const pattern = o.message ?? defaults[o.type]
      o.patterns = compilePattern(pattern)
      if (o.interval !== undefined) o.patterns.ms = o.interval
      o.collision = pattern.includes('collision_')
    }
  }
  send(pattern, time) {
    this.emit({ patterns: compilePattern('1, ' + pattern) }, globalValues(this.score, time))
  }
  trigger(t, time, c) {
    if (t?.type !== 'trigger' || !t.active || t.mute) return
    const env = values(this.score, c ?? { id: '', pos: t.pos }, time, t)
    t.flashCursor = c?.id
    t.flash = performance.now() + 1000 * env.trigger_duration
    this.emit(t, env)
    if (env.trigger_duration > 0 && /\btrigger_value\b/.test(t.message)) {
      clearTimeout(this.releases.get(t))
      const timer = setTimeout(
        () => {
          this.releases.delete(t)
          this.emit(t, { ...env, trigger_value: 0, trigger_message_id: t.messageId })
        },
        Math.min(2147483647, env.trigger_duration * 1000),
      )
      this.releases.set(t, timer)
    }
  }
  transport(status, time, verbose) {
    if (this.score)
      this.emit(
        { patterns: compilePattern(defaults.transport) },
        { ...globalValues(this.score, time), status, global_time_verbose: verbose },
      )
  }
  advance(from, to, solo, selected) {
    const score = this.score
    this.changed = false
    const chosen = (o) => (selected instanceof Set ? selected.has(o.id) : o.id === selected)
    const audible = (o) => o && !o.mute && (!this.hasSolo || o.solo) && (!solo || chosen(o))
    for (const c of score.cursors) {
      if (
        !c.active ||
        !c.patterns.actions.length ||
        !(audible(c) || (!c.mute && audible(c.track))) ||
        !c.period
      )
        continue
      const elapsed = (to - (this.last.get(c) ?? -Infinity)) * 1000
      if (to < c.delay || elapsed < c.patterns.ms || (!c.repeat && from >= c.period + c.delay)) continue
      const ms = c.patterns.ms
      this.last.set(c, ms > 0 && Number.isFinite(elapsed) ? to - (elapsed % ms) / 1000 : to)
      if (c.collision) {
        for (const contact of collisions(score, c, to)) this.emit(c, values(score, c, to, null, contact))
      } else this.emit(c, values(score, c, to))
    }
    for (const { time, c, t } of crossings(score, from, to)) {
      if (t.mute || c.mute || !(audible(c) || audible(t) || audible(c.track))) continue
      if ((time - (this.last.get(t) ?? -Infinity)) * 1000 < t.patterns.ms) continue
      this.last.set(t, time)
      this.trigger(t, time, c)
    }
    if (this.changed) prepare(score)
    return this.changed
  }
}
