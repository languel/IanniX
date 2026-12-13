// Trace the boundary of locally rasterized type. Keep all contours in drawing order.
export function contours(mask, width, height) {
  const edges = new Map()
  const add = (a, b) => edges.set(a, b)
  const stride = width + 1
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x,
        a = y * stride + x
      if (!mask[i]) continue
      if (!y || !mask[i - width]) add(a, a + 1)
      if (x === width - 1 || !mask[i + 1]) add(a + 1, a + 1 + stride)
      if (y === height - 1 || !mask[i + width]) add(a + stride + 1, a + stride)
      if (!x || !mask[i - 1]) add(a + stride, a)
    }
  const points = []
  while (edges.size) {
    let key = edges.keys().next().value
    const part = []
    while (edges.has(key)) {
      part.push([key % stride, Math.floor(key / stride)])
      const next = edges.get(key)
      edges.delete(key)
      key = next
    }
    if (part.length < 4) continue
    for (let i = 0; i < part.length; i += 3) {
      const a = part[i],
        b = part[(i + 1) % part.length],
        c = part[(i + 2) % part.length]
      points.push([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3])
    }
    points.push(part[0])
  }
  return points
}
export function glyphs(text, family, scale) {
  const canvas = new OffscreenCanvas(1, 1),
    ctx = canvas.getContext('2d')
  const font = '150px "' + family.replaceAll('_', ' ') + '", sans-serif'
  ctx.font = font
  const w = (canvas.width = Math.min(4096, Math.ceil(ctx.measureText(text).width) + 24))
  const h = (canvas.height = 220)
  ctx.font = font
  ctx.fillText(text, 12, 160)
  const pixels = ctx.getImageData(0, 0, w, h).data
  const mask = Uint8Array.from({ length: w * h }, (_, i) => pixels[4 * i + 3] > 127)
  return contours(mask, w, h).map(([x, y]) => [((x - 12) * scale) / 3, ((160 - y) * scale) / 3])
}
