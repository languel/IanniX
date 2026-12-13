// QEasingCurve's first families each have In, Out, InOut and OutIn variants.
const families = [
  (t) => t * t,
  (t) => t ** 3,
  (t) => t ** 4,
  (t) => t ** 5,
  (t) => 1 - Math.cos((t * Math.PI) / 2),
  (t) => (t === 0 ? 0 : 2 ** (10 * (t - 1))),
  (t) => 1 - Math.sqrt(1 - t * t),
]
export function ease(type, x) {
  const fn = families[Math.floor((type - 1) / 4)]
  if (!fn) return x
  switch ((type - 1) % 4) {
    case 0:
      return fn(x)
    case 1:
      return 1 - fn(1 - x)
    case 2:
      return x < 0.5 ? fn(2 * x) / 2 : 1 - fn(2 - 2 * x) / 2
    case 3:
      return x < 0.5 ? (1 - fn(1 - 2 * x)) / 2 : 0.5 + fn(2 * x - 1) / 2
  }
}
function inverse(type, y) {
  if (!type || y === 0 || y === 1) return y
  let a = 0,
    b = 1
  for (let i = 0; i < 28; i++) {
    const mid = (a + b) / 2
    if (ease(type, mid) < y) a = mid
    else b = mid
  }
  return (a + b) / 2
}
export function schedule(c) {
  const length = c.track?.length || 0
  const [offset = 0, start = 0, end = 0] = c.offset || []
  c.start = start / length || 0
  c.span = (end > 0 ? end / length : 1) - c.start
  c.duration = Math.abs((c.auto ? c.speed : length / c.speed) / c.factor)
  c.delay = -offset
  if (c.seek && Number.isFinite(c.duration)) {
    c.delay =
      (c.seek.at ?? 0) -
      (c.seek.percent ? Math.min(1, Math.max(0, c.seek.value)) * c.duration : c.seek.value)
  }
  c.laps = []
  c.period = 0
  c.repeat = true
  c.events = []
  if (!length || !Number.isFinite(c.duration) || c.duration <= 0 || c.span <= 0) return
  for (const factor of c.pattern) {
    if (!Number.isFinite(factor) || !factor) {
      c.repeat = false
      break
    }
    const duration = (c.duration * c.span) / Math.abs(factor)
    const reverse = c.speed * c.factor * factor < 0
    const lap = { start: c.period, duration, reverse }
    c.laps.push(lap)
    for (const h of c.hits) {
      const u = (inverse(c.easing, h.at) - c.start) / c.span
      if (u >= 0 && u <= 1) c.events.push({ ...h, at: c.period + duration * (reverse ? 1 - u : u) })
    }
    c.period += duration
  }
}
export function phase(c, time) {
  if (!c.period) return { fraction: 0, stopped: true, reverse: false }
  const elapsed = time - c.delay
  const stopped = elapsed < 0 || (!c.repeat && elapsed >= c.period)
  const local = Math.max(0, c.repeat ? elapsed % c.period : Math.min(elapsed, c.period))
  const lap = c.laps.find((l) => local < l.start + l.duration) ?? c.laps.at(-1)
  const progress = (local - lap.start) / lap.duration
  const fraction = c.start + c.span * (lap.reverse ? 1 - progress : progress)
  const loop = Math.max(
    0,
    (c.repeat ? Math.floor(elapsed / c.period) * c.laps.length : 0) + c.laps.indexOf(lap),
  )
  return {
    loop,
    fraction: ease(c.easing, Math.max(0, Math.min(1, fraction))),
    stopped,
    reverse: lap.reverse,
  }
}
export function crossings(score, from, to) {
  const events = []
  for (const c of score.cursors) {
    if (!c.active || !c.period || !c.events.length) continue
    const last = c.repeat ? Math.floor((to - c.delay) / c.period) : 0
    const first = c.repeat ? Math.max(0, Math.floor((from - c.delay) / c.period) - 1, last - 256) : 0
    if (!Number.isFinite(first) || !Number.isFinite(last) || last > Number.MAX_SAFE_INTEGER) continue
    for (let cycle = first; cycle <= last; cycle++) {
      for (const { at, t } of c.events) {
        const time = c.delay + cycle * c.period + at
        if (t.active && time > from && time <= to) events.push({ time, c, t })
      }
    }
  }
  return events.sort((a, b) => a.time - b.time)
}
