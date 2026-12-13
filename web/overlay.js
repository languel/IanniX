import { position, vec } from './engine.js'
import { Vector3 } from 'three/webgpu'
function editable(o) {
  return o?.type === 'curve' && !o.ellipse && !o.equation && !o.text && !o.resize
}
export function nearPoint(o, p, unit) {
  if (!editable(o)) return -1
  return o.points.findIndex(
    (q) => q && Math.hypot(q[0] + o.pos[0] - p.x, q[1] + o.pos[1] - p.y) < 7 / unit,
  )
}
export function overlay(canvas, render) {
  const layer = document.createElement('canvas')
  layer.id = 'overlays'
  canvas.after(layer)
  const ctx = layer.getContext('2d')
  let clear = true
  return function draw(score, selection, drag, time) {
    const first = selection.size === 1 ? score.objects.get(selection.values().next().value) : null
    const handles = editable(first) && score.view.rotate.every((v) => !v)
    const showLabels = render.settings.labels && score.hasLabels
    const preview = drag?.end && ['Circle', 'Straight curve', 'Smooth curve', 'box'].includes(drag.mode)
    if (!handles && !showLabels && !preview && clear) return
    const dpr = Math.min(2, devicePixelRatio)
    if (layer.width !== canvas.width || layer.height !== canvas.height) {
      layer.width = canvas.width
      layer.height = canvas.height
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight)
    clear = !handles && !showLabels && !preview
    ctx.fillStyle = ctx.strokeStyle = render.settings.dark ? '#e9e8e5' : '#333'
    if (showLabels) {
      ctx.font = '11px -apple-system, sans-serif'
      for (const o of score.objects.values()) {
        if (!o.label) continue
        const [x, y] = render.screen(o.type === 'cursor' ? position(o, time).point : vec(o.pos), o)
        ctx.fillText(o.label.toUpperCase(), x + 11, y - 10)
      }
    }
    if (handles) {
      ctx.fillStyle = render.settings.dark ? '#1b1b1b' : '#ebebe9'
      ctx.strokeStyle = render.settings.dark ? '#ffd0b1' : '#96401c'
      ctx.lineWidth = 1.5
      const stride = Math.max(1, Math.ceil(first.points.length / 250))
      for (let i = 0; i < first.points.length; i += stride) {
        if (!first.points[i]) continue
        const [x, y] = render.screen(vec(first.points[i]).add(vec(first.pos)), first)
        ctx.beginPath()
        ctx.arc(x, y, 3.25, 0, 2 * Math.PI)
        ctx.fill()
        ctx.stroke()
      }
    }
    if (!preview) return
    const project = ([x, y]) => render.screen(new Vector3(x, y, 0))
    const [x, y] = project(drag.start),
      [u, v] = project(drag.end)
    ctx.save()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = render.settings.dark ? '#e9e8e5' : '#333'
    ctx.beginPath()
    switch (drag.mode) {
      case 'Circle':
        ctx.arc(x, y, Math.hypot(u - x, v - y), 0, 2 * Math.PI)
        break
      case 'box':
        ctx.setLineDash([4, 3])
        ctx.rect(x, y, u - x, v - y)
        ctx.fillStyle = '#9992'
        ctx.fill()
        break
      default:
        ctx.moveTo(x, y)
        for (const p of drag.points) ctx.lineTo(...project(p))
        ctx.lineTo(u, v)
    }
    ctx.stroke()
    ctx.restore()
  }
}
