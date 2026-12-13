// NxCurve::setPointAt uses one fifth of the vector between neighbours
// for each Bézier handle, including the seam of a closed curve.
export function smoothHandles(points) {
  const last = points.length - 1
  const closed = last > 1 && points[0].every((v, i) => v === points[last][i])
  return points.map((p, i) => {
    const before = points[i - 1] ?? (closed ? points[last - 1] : p)
    const after = points[i + 1] ?? (closed ? points[1] : p)
    return p.map((_, axis) => (after[axis] - before[axis]) / 5)
  })
}
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
export function nextPoint(points, p, zoom) {
  const first = points[0]
  const radius = (0.25 * zoom) / 100
  return points.length > 1 && Math.abs(first[0] - p[0]) < radius && Math.abs(first[1] - p[1]) < radius
    ? first
    : p
}
export function addPoint(points, p, spacing = 0) {
  if (points.length && distance(points.at(-1), p) <= spacing) return
  points.push(p)
}
