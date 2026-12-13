import { addPoint, nextPoint, distance } from './drawing.js'
import { createObject, enclosed, pointCommand } from './editing.js'
import { nearPoint, overlay } from './overlay.js'
import { prepare } from './engine.js'
import { $ } from './ui.js'

export function interaction(canvas, render, read, select, edit, selection, allowed, exitTool) {
  const draw = overlay(canvas, render)
  let drag, draft
  function finish() {
    if (!draft) return
    const { mode, start, points, auto } = draft
    draft = null
    drag = null
    exitTool()
    if (points.length < 2) return
    const id = String(read().score.next)
    edit(createObject(mode, id, start, points.at(-1), points, auto), [id])
  }
  function undoPoint() {
    if (!draft) return false
    draft.points.pop()
    if (!draft.points.length) draft = null
    else draft.end = draft.points.at(-1)
    return true
  }
  function coords(e) {
    const p = render.mouse(e.clientX, e.clientY)
    if (allowed.snapX) p.x = Math.round(p.x)
    if (allowed.snapY) p.y = Math.round(p.y)
    return [p.x, p.y].map((v) => +v.toFixed(5))
  }
  function cancel() {
    if (!drag) return
    const { score } = drag
    if (draft && drag.count !== undefined) {
      draft.points.length = drag.count
      if (!drag.count) draft = null
      else draft.end = draft.points.at(-1)
    }
    if (drag.mode === 'move') {
      for (const [o, pos] of drag.initial) o.pos = pos
      prepare(score)
      render.updateGeometry()
    }
    if (drag.mode === 'point') {
      drag.curve.points[drag.index] = drag.before
      prepare(score)
      render.updateGeometry()
    }
    drag = null
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onwheel = (e) => {
    e.preventDefault()
    const { score } = read()
    if (!score) return
    const { view } = score
    const prev = view.zoom
    view.zoom = Math.min(2500, Math.max(2, prev * Math.exp(e.deltaY * 0.001)))
    if (view.rotate.every((v) => !v)) {
      const p = render.mouse(e.clientX, e.clientY)
      view.center[0] += (p.x - view.center[0]) * (1 - view.zoom / prev)
      view.center[1] += (p.y - view.center[1]) * (1 - view.zoom / prev)
    }
  }
  canvas.onpointerdown = (e) => {
    const { score, tool, time, lock } = read()
    if (!score || drag) return
    canvas.setPointerCapture(e.pointerId)
    const rotate = e.button === 2 || e.altKey
    const flat = score.view.rotate.every((x) => !x)
    const start = coords(e)
    let mode = rotate ? 'rotate' : !flat || e.button === 1 ? 'pan' : tool
    const view = structuredClone(score.view)
    drag = { score, start, x: e.clientX, y: e.clientY, points: [start], view, pointer: e.pointerId }
    if (mode === 'Straight curve' || mode === 'Smooth curve') {
      draft ??= { mode, start, points: [], auto: read().auto, end: start }
      drag.count = draft.points.length
      const p = nextPoint(draft.points, start, score.view.zoom)
      if (p === draft.start && drag.count > 1) {
        addPoint(draft.points, p)
        finish()
        return
      }
      addPoint(draft.points, start)
      draft.end = start
    }
    if (mode === 'Select') {
      const p = render.mouse(e.clientX, e.clientY)
      const curve = selection.size === 1 ? score.objects.get(selection.values().next().value) : null
      const index = lock || !allowed.curve ? -1 : nearPoint(curve, p, render.unit)
      if (index >= 0 && !e.shiftKey) {
        Object.assign(drag, { mode: 'point', curve, index, before: curve.points[index].slice() })
        return
      }
      const o = render.pick(p, time, allowed)
      if (e.shiftKey) {
        if (o) {
          const ids = new Set(selection)
          if (ids.has(o.id)) ids.delete(o.id)
          else ids.add(o.id)
          select([...ids])
          mode = 'none'
        } else mode = 'box'
      } else {
        if (!o || !selection.has(o.id)) select(o ? [o.id] : [])
        mode = o ? (lock ? 'none' : 'move') : 'pan'
      }
    }
    drag.mode = mode
    if (mode === 'move')
      drag.initial = new Map(
        [...selection]
          .map((id) => score.objects.get(id))
          .filter((o) => o && o.type !== 'cursor')
          .map((o) => [o, o.pos.slice()]),
      )
  }
  canvas.onpointermove = (e) => {
    const { score, tool } = read()
    if (!score) return
    const p = coords(e)
    $('point').textContent = p.map((v) => v.toFixed(3)).join(' / ')
    if (!drag) {
      if (draft) draft.end = nextPoint(draft.points, p, score.view.zoom)
      if (tool === 'Select') {
        const o = selection.size === 1 ? score.objects.get(selection.values().next().value) : null
        canvas.style.cursor =
          nearPoint(o, render.mouse(e.clientX, e.clientY), render.unit) >= 0 ? 'move' : 'default'
      }
      return
    }
    if (score !== drag.score || drag.pointer !== e.pointerId) return
    drag.end = p
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    const u = 1 / render.unit
    if (drag.mode === 'pan')
      score.view.center = [
        drag.view.center[0] - dx * u,
        drag.view.center[1] + dy * u,
        drag.view.center[2],
      ]
    if (drag.mode === 'rotate')
      score.view.rotate = [
        drag.view.rotate[0] + dx * 0.35,
        drag.view.rotate[1] + dy * 0.35,
        drag.view.rotate[2],
      ]
    if (draft && drag.count !== undefined) {
      if (drag.mode === 'Smooth curve') {
        for (const sample of e.getCoalescedEvents?.() ?? [])
          addPoint(draft.points, coords(sample), 2 * u)
        addPoint(draft.points, p, 2 * u)
      }
      draft.end = p
    }
    if (drag.mode === 'point') {
      const { curve, index } = drag
      const point = curve.points[index]
      drag.target = [p[0] - curve.pos[0], p[1] - curve.pos[1]]
      for (let i = 0; i < 2; i++)
        point[i] += (drag.target[i] - point[i]) / Math.max(1, curve.elasticity || 1)
      prepare(score)
      render.updateGeometry()
    }
    if (drag.mode === 'move') {
      for (const [o, initial] of drag.initial)
        o.pos = initial.map((x, i) => (i === 2 ? x : +(x + p[i] - drag.start[i]).toFixed(5)))
      prepare(score)
      render.updateGeometry()
    }
  }
  canvas.ondblclick = (e) => {
    if (e.altKey && !e.ctrlKey) {
      if (read().score) render.topView()
      return
    }
    finish()
  }
  canvas.onpointercancel = cancel
  canvas.onpointerleave = () => {
    $('point').textContent = ''
    if (draft && !drag) draft.end = draft.points.at(-1)
  }
  canvas.onpointerup = (e) => {
    if (!drag || drag.pointer !== e.pointerId) return
    const { mode, start, points, initial, curve, index, before, score, target } = drag
    drag = null
    const { time, auto, score: current } = read()
    if (current !== score) return
    const end = coords(e)
    if (mode === 'box') {
      select([...selection, ...enclosed(score, start, end, allowed, time)])
      return
    }
    if (mode === 'move') {
      const commands = []
      for (const [o, prev] of initial)
        if (o.pos.join() !== prev.join()) commands.push('setPos ' + o.id + ' ' + o.pos.join(' '))
      if (commands.length) edit(commands)
      return
    }
    if (mode === 'point') {
      if (target) curve.points[index].splice(0, 2, ...target)
      if (curve.points[index].join() !== before.join()) edit([pointCommand(curve, index)])
      return
    }
    if (draft && mode === draft.mode) {
      if (distance(start, end) * render.unit > 3) {
        const p = nextPoint(draft.points, end, score.view.zoom)
        addPoint(draft.points, p)
        draft.end = p
        if (p === draft.start) finish()
      }
      return
    }
    if (!['Circle', 'Trigger'].includes(mode)) return
    const id = String(score.next)
    edit(createObject(mode, id, start, end, points, auto), [id])
  }
  return {
    cancel,
    finish,
    undoPoint,
    discard() {
      draft = drag = null
      exitTool()
    },
    get drawing() {
      return !!draft
    },
    draw(score, time) {
      $('draftTools').hidden = !draft
      draw(score, selection, draft ?? drag, time)
    },
  }
}
