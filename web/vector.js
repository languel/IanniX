import svgpath from 'svgpath'

// IanniX stores cubic handles relative to the previous and current vertices.
export function pathPoints(data, scale = 1) {
  const path = svgpath(data).abs().unshort().unarc()
  if (path.err) throw Error(path.err)
  const pts = []
  let first
  path.iterate(([cmd, ...a], index, x, y) => {
    const point = (u, v) => [u * scale, -v * scale, 0]
    const cubic = (ax, ay, bx, by, u, v) =>
      pts.push([...point(u, v), ...point(ax - x, ay - y), ...point(bx - u, by - v)])
    switch (cmd) {
      case 'M':
        first = point(...a)
        pts.push(first)
        break
      case 'L':
        pts.push(point(...a))
        break
      case 'H':
        pts.push(point(a[0], y))
        break
      case 'V':
        pts.push(point(x, a[0]))
        break
      case 'C':
        cubic(...a)
        break
      case 'Q': {
        const [cx, cy, u, v] = a
        cubic((x + 2 * cx) / 3, (y + 2 * cy) / 3, (u + 2 * cx) / 3, (v + 2 * cy) / 3, u, v)
        break
      }
      case 'Z':
        if (first) pts.push(first.slice())
        break
    }
  })
  return pts
}
function shape(node) {
  const n = (name) => Number(node.getAttribute(name)) || 0
  switch (node.localName) {
    case 'path':
      return node.getAttribute('d') || ''
    case 'polygon':
    case 'polyline':
      return 'M' + node.getAttribute('points') + (node.localName === 'polygon' ? 'Z' : '')
    case 'line':
      return 'M' + [n('x1'), n('y1')] + 'L' + [n('x2'), n('y2')]
    case 'rect':
      return 'M' + [n('x'), n('y')] + 'h' + n('width') + 'v' + n('height') + 'h' + -n('width') + 'Z'
    case 'circle':
    case 'ellipse': {
      const x = n('cx'),
        y = n('cy'),
        rx = n('r') || n('rx'),
        ry = n('r') || n('ry')
      return (
        'M' +
        [x - rx, y] +
        'a' +
        [rx, ry, 0, 1, 0, rx * 2, 0] +
        'a' +
        [rx, ry, 0, 1, 0, -rx * 2, 0] +
        'Z'
      )
    }
  }
}
export function svgCommands(text, next, extent = 8) {
  const xml = new DOMParser().parseFromString(text, 'image/svg+xml')
  if (xml.querySelector('parsererror') || xml.documentElement.localName !== 'svg')
    throw Error('Invalid SVG')
  const paths = []
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  for (const node of xml.querySelectorAll('path,polyline,polygon,line,rect,ellipse,circle')) {
    if (node.closest('defs,clipPath,mask,symbol')) continue
    const p = svgpath(shape(node)).abs().unshort().unarc()
    for (let parent = node; parent; parent = parent.parentElement) {
      const transform = parent.getAttribute('transform')
      if (transform) p.transform(transform)
    }
    p.round(6)
    for (const subpath of p.toString().split(/(?=M)/)) {
      const pts = pathPoints(subpath)
      if (pts.length < 2) continue
      for (const [x, y] of pts) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
      paths.push(subpath)
    }
  }
  if (!paths.length) throw Error('No vector paths in this SVG')
  const scale = extent / Math.max(right - left, bottom - top, 1e-5)
  const commands = [],
    ids = []
  for (const path of paths) {
    const id = String(next++)
    ids.push(id)
    commands.push(
      'add curve ' + id,
      'setPos current ' + [(-scale * (left + right)) / 2, (-scale * (top + bottom)) / 2].join(' '),
      'setPointsPath current ' + scale + ' ' + path,
    )
  }
  return { commands, ids }
}
