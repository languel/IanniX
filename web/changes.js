import { parse } from './script.js'
import { prepare } from './engine.js'
import { append } from './document.js'

// A device can send hundreds of position updates per second. Keep the last
// absolute assignment per property until a relative or structural edit occurs.
export function record(source, commands) {
  const stored = commands.filter((line) =>
    /^(?:add|remove|clear|set\w+|register\w+|translate\w*|shiftpoints|removepointat)\s/i.test(
      line + ' ',
    ),
  )
  if (!stored.length) return source
  const marker = '//GUI: NEVER EVER REMOVE THIS LINE'
  const end = source.lastIndexOf(marker)
  const command = stored[0]
  const match = command.match(
    /^(set(?:pos[xyz]?|size|label|width|depth|speedf?|triggeroff|active|mute|solo|color\w*|equationparam))\s+(\d+)\s+/i,
  )
  if (match && stored.length === 1 && end > source.indexOf(marker)) {
    const start = source.lastIndexOf('\n', end - 2) + 1
    const prefix = '    run(' + JSON.stringify(match[0]).slice(0, -1)
    if (source.startsWith(prefix, start) && !/^setequationparam/i.test(command))
      source = source.slice(0, start) + source.slice(end)
  }
  return append(source, stored)
}

// Only copy persistent fields. Geometry, clocks and compiled patterns are
// derived from the new model. Invalid input must leave the playing score intact.
export function change(score, commands, time = 0) {
  const objects = new Map()
  for (const [id, o] of score.objects) {
    const { patterns, track, hits, events, path, dist, laps, ...data } = o
    objects.set(id, structuredClone(data))
  }
  const { view, groups, colors, textures, background, current, lastCurve, next, warnings } = score
  const candidate = parse(commands, {
    ...structuredClone({
      view,
      groups,
      colors,
      textures,
      background,
      current,
      lastCurve,
      next,
      warnings,
    }),
    objects,
  })
  for (const o of candidate.objects.values()) {
    if (o.seek && o.seek.at === undefined) o.seek.at = time
    if (!['trigger', 'cursor', 'curve'].includes(o.type) || !/^\d+$/.test(o.id))
      throw Error('Invalid score object')
    if (![...o.pos, o.size, o.width, o.depth, o.factor, o.speed].every(Number.isFinite))
      throw Error('Invalid value on ' + o.type + ' ' + o.id)
  }
  if (![...candidate.view.center, ...candidate.view.rotate, candidate.view.zoom].every(Number.isFinite))
    throw Error('Invalid viewport')
  return prepare(candidate)
}
