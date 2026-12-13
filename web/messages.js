import { expression, sampleCurve } from './expressions.js'
import { position, crossings, prepare } from './engine.js'
export const defaults = {
  cursor:
    '20, osc://ip_out:port_out/cursor cursor_id cursor_group_id cursor_value_x cursor_value_y cursor_value_z cursor_xPos cursor_yPos cursor_zPos',
  trigger:
    '1, osc://ip_out:port_out/trigger trigger_id trigger_group_id trigger_value_x trigger_value_y trigger_value_z trigger_xPos trigger_yPos trigger_zPos cursor_id cursor_group_id, midi://midi_out/notef 1 trigger_value_y trigger_value_x trigger_duration',
  transport:
    '0, osc://ip_out:port_out/transport status global_time global_time_verbose nb_triggers nb_cursors nb_curves',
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
      action = { url: token, values: [] }
      actions.push(action)
      continue
    }
    if (token.startsWith('{')) action.values.push(expression(token.slice(1, -1))[0])
    else action.values.push((env) => (Object.hasOwn(env, token) ? env[token] : typed(token)))
  }
  return { ms, actions }
}
function globalValues(score, time) {
  return {
    global_time: time,
    nb_triggers: score.triggers.length,
    nb_cursors: score.cursors.length,
    nb_curves: score.curves.length,
  }
}
export function values(score, c, time, t) {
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
  add(c, state.point.toArray(), 'cursor')
  env.cursor_time_percent = state.fraction ?? 0
  env.cursor_time = (state.fraction ?? 0) * (c.track?.length || 0)
  env.cursor_angle = (Math.atan2(-state.normal.x, state.normal.y) * 180) / Math.PI
  if (t) {
    add(t, t.pos, 'trigger')
    env.trigger_value = 1
    env.trigger_duration = t.triggeroff ?? 1
  }
  return env
}

export function direct(score, cmd, args) {
  const [id, key, value] = args
  if (cmd === 'rotate') {
    const angles = args.slice(-3).map(Number)
    if (angles.length === 3 && angles.every(Number.isFinite)) score.view.rotate = angles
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
    this.last = new Map()
  }
  emit(owner, env) {
    const { actions } = owner.patterns
    for (const { url, values } of actions) {
      const args = values.map((f) => f(env))
      if (url === 'direct://') {
        if (direct(this.score, String(args[0]), args.slice(1))) this.changed = true
      } else this.output(url, args)
    }
  }
  attach(score) {
    this.score = score
    this.reset()
    for (const o of [...score.cursors, ...score.triggers])
      o.patterns = compilePattern(o.message ?? defaults[o.type])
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
    for (const c of score.cursors) {
      if (!c.active || !c.patterns.actions.length || (solo && c.id !== selected) || !c.period) continue
      const elapsed = (to - (this.last.get(c) ?? -Infinity)) * 1000
      if (elapsed < c.patterns.ms || (!c.repeat && from >= c.period + c.delay)) continue
      this.last.set(c, to)
      this.emit(c, values(score, c, to))
    }
    for (const { time, c, t } of crossings(score, from, to)) {
      if (solo && ![c.id, t.id].includes(selected)) continue
      if ((time - (this.last.get(t) ?? -Infinity)) * 1000 < t.patterns.ms) continue
      this.last.set(t, time)
      t.flash = time + 0.125
      this.emit(t, values(score, c, time, t))
    }
    if (this.changed) prepare(score)
    return this.changed
  }
}
