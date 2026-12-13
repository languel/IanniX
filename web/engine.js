import { smoothHandles } from './drawing.js'
import { schedule, phase } from './motion.js'
export { crossings } from './motion.js'
import { Vector3, CubicBezierCurve3 } from 'three/webgpu'
export const vec = ([x = 0, y = 0, z = 0]) => new Vector3(x, y, z)
// Keep derivative data with the sampled path. Rebuilding geometry invalidates
// it automatically, and document snapshots only need the authored points.
const spans = new WeakMap()
function path(o) {
  const origin = vec(o.pos)
  if (o.ellipse) {
    const [x, y = x] = o.ellipse
    return Array.from({ length: 257 }, (_, i) =>
      new Vector3(x * Math.cos((i * Math.PI) / 128), y * Math.sin((i * Math.PI) / 128), 0).add(origin),
    )
  }
  const knots = o.points.filter(Boolean)
  const points = knots.map((p) => vec(p).add(origin))
  const smooth = o.smooth && points.length > 2
  if (!smooth && !knots.some((p) => p.length >= 7)) return points
  const handles = smooth ? smoothHandles(points.map((p) => p.toArray())).map(vec) : null
  const samples = [points[0]],
    segments = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      p = knots[i]
    if (!handles && p.length < 7) {
      samples.push(b)
      continue
    }
    const first = handles ? handles[i - 1] : vec(p.slice(3, p.length >= 9 ? 6 : 5))
    const last = handles ? handles[i].clone().negate() : vec(p.slice(p.length >= 9 ? 6 : 5))
    const cubic = new CubicBezierCurve3(a, a.clone().add(first), b.clone().add(last), b)
    const steps = smooth ? 16 : 24
    const span = {
      start: samples.length - 1,
      steps,
      first,
      middle: cubic.v2.clone().sub(cubic.v1),
      last: last.negate(),
    }
    for (let j = 1; j <= steps; j++) {
      segments[samples.length] = span
      samples.push(cubic.getPoint(j / steps))
    }
  }
  spans.set(samples, segments)
  return samples
}

// Use the derivative of the original cubic, not the heading of its display
// segment. For sampled equations and ellipses interpolate centered differences
// at adjacent samples. Authored straight segments keep their sharp corners.
function direction(curve, i, u) {
  const path = curve.path
  const segment = () =>
    path[i]
      .clone()
      .sub(path[i - 1])
      .normalize()
  const span = spans.get(path)?.[i]
  if (span) {
    const t = (i - 1 + u - span.start) / span.steps
    const v = span.first
      .clone()
      .multiplyScalar((1 - t) ** 2)
      .addScaledVector(span.middle, 2 * t * (1 - t))
      .addScaledVector(span.last, t * t)
    if (curve.scale < 0) v.negate()
    if (curve.resize) {
      v.x *= curve.resize[0] / curve.baseSize[0]
      v.y *= curve.resize[1] / curve.baseSize[1]
    }
    return v.lengthSq() ? v.normalize() : segment()
  }
  if (!curve.ellipse && !curve.equation) return segment()
  const last = path.length - 1
  const closed = last > 2 && path[0].distanceToSquared(path[last]) < 1e-16
  function heading(j) {
    const before = path[j - 1] ?? (closed ? path[last - 1] : path[j])
    const after = path[j + 1] ?? (closed ? path[1] : path[j])
    return after.clone().sub(before)
  }
  const v = heading(i - 1).lerp(heading(i), u)
  return v.lengthSq() ? v.normalize() : segment()
}
export function prepare(score) {
  const list = [...score.objects.values()]
  score.hasLabels = list.some((o) => o.label)
  score.triggers = list.filter((o) => o.type === 'trigger')
  score.curves = list.filter((o) => o.type === 'curve')
  for (const o of score.curves) {
    o.path = path(o)
    if (Number.isFinite(o.scale)) {
      const origin = vec(o.pos)
      for (const p of o.path) p.sub(origin).multiplyScalar(o.scale).add(origin)
    }
    let length = 0
    if (o.resize) {
      o.baseSize ??= ['x', 'y'].map((k) => {
        let min = Infinity,
          max = -Infinity
        for (const p of o.path) {
          min = Math.min(min, p[k])
          max = Math.max(max, p[k])
        }
        return max - min || 1
      })
      for (const p of o.path) {
        p.x = o.pos[0] + ((p.x - o.pos[0]) * o.resize[0]) / o.baseSize[0]
        p.y = o.pos[1] + ((p.y - o.pos[1]) * o.resize[1]) / o.baseSize[1]
      }
    }
    o.dist = o.path.map((p, i) => (i ? (length += p.distanceTo(o.path[i - 1])) : 0))
    if (o.ellipse || o.equation) {
      if (o.ellipse) length = Math.PI * Math.SQRT2 * Math.hypot(...o.ellipse)
      o.dist = o.path.map((_, i) => (length * i) / (o.path.length - 1))
    }
    if (o.fixedLength > 0 && length) {
      o.dist = o.dist.map((d) => (d * o.fixedLength) / length)
      length = o.fixedLength
    }
    o.bounds = ['x', 'y', 'z'].flatMap((k) =>
      o.path.reduce(
        ([min, max], p) => [Math.min(min, p[k]), Math.max(max, p[k])],
        [Infinity, -Infinity],
      ),
    )
    o.length = length
  }
  score.cursors = list.filter((o) => o.type === 'cursor')
  const attached = new Set(score.cursors.map((c) => c.curve))
  for (const o of score.curves) o.simple = !attached.has(o.id)
  for (const c of score.cursors) {
    const curve = (c.track = score.objects.get(c.curve))
    c.hits = []
    if (!curve?.length) {
      schedule(c)
      continue
    }
    const mode = c.boundssourcemode?.[0] ?? (c.boundssource ? 3 : 1)
    c.bounds =
      mode === 3 && c.boundssource
        ? c.boundssource
        : curve.bounds.map(
            (v, i) => v + (mode === 1 ? ((i % 2 ? 1 : -1) * (i < 4 ? c.width : c.depth)) / 2 : 0),
          )
    if (c.fire === 'none') {
      schedule(c)
      continue
    }
    for (const t of score.triggers) {
      const [x, y, z] = t.pos,
        B = curve.bounds,
        r = Math.hypot(c.width, c.depth) / 2
      if (x < B[0] - r || x > B[1] + r || y < B[2] - r || y > B[3] + r || z < B[4] - r || z > B[5] + r)
        continue
      if (c.fire === 'group' && t.group !== c.group) continue
      const target = vec(t.pos)
      for (let i = 1; i < curve.path.length; i++) {
        const a = curve.path[i - 1],
          b = curve.path[i]
        const delta = b.clone().sub(a),
          v = target.clone().sub(a)
        const u = v.dot(delta) / delta.lengthSq()
        if (!(u >= 0 && u <= 1)) continue
        const d = v.addScaledVector(delta, -u)
        const side = new Vector3(-delta.y, delta.x, 0).normalize()
        if (!side.lengthSq()) side.y = 1
        const axis = delta.normalize().cross(side)
        if (Math.abs(d.dot(axis)) > c.depth / 2 || Math.abs(d.dot(side)) > c.width / 2) continue
        const at = (curve.dist[i - 1] + (curve.dist[i] - curve.dist[i - 1]) * u) / curve.length
        if (!c.hits.some((h) => h.t === t && Math.abs(h.at - at) < 1e-6)) c.hits.push({ at, t })
      }
    }
    schedule(c)
  }
  return score
}
export function position(c, time) {
  const curve = c.track
  if (!curve?.length)
    return {
      point: curve?.path?.[0]?.clone() ?? vec(c.pos),
      normal: new Vector3(0, 1, 0),
      stopped: true,
    }
  const state = phase(c, time)
  const d = curve.length * state.fraction
  let i = 1,
    hi = curve.path.length - 1
  while (i < hi) {
    const mid = (i + hi) >> 1
    if (curve.dist[mid] < d) i = mid + 1
    else hi = mid
  }
  const a = curve.path[i - 1],
    b = curve.path[i]
  const u = (d - curve.dist[i - 1]) / (curve.dist[i] - curve.dist[i - 1] || 1)
  const point = a.clone().lerp(b, u)
  const tangent = direction(curve, i, u)
  const normal = new Vector3(-tangent.y, tangent.x, 0).normalize()
  if (!normal.lengthSq()) normal.y = 1
  const binormal = tangent.clone().cross(normal).normalize()
  return { point, normal, tangent, binormal, ...state }
}

// Intersect the cursor's finite plane with each other curve. Keep one contact per curve.
export function collisions(score, c, time) {
  const { point, normal, tangent, binormal } = position(c, time)
  if (!tangent) return []
  const contacts = []
  for (const o of score.curves) {
    if (!o.active || o.mute || o === c.track) continue
    let previous
    for (let i = 0; i < o.path.length; i++) {
      const b = o.path[i]
      const next =
        (b.x - point.x) * tangent.x + (b.y - point.y) * tangent.y + (b.z - point.z) * tangent.z
      if (i && next * previous <= 0 && previous !== next) {
        const hit = o.path[i - 1].clone().lerp(b, previous / (previous - next))
        const d = hit.clone().sub(point)
        if (Math.abs(normal.dot(d)) <= c.width / 2 && Math.abs(binormal.dot(d)) <= c.depth / 2) {
          contacts.push({ curve: o, point: hit })
          break
        }
      }
      previous = next
    }
  }
  return contacts
}
