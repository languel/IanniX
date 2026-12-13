import { rgba, hex, rgb } from './colors.js'
import { ask } from './ui.js'
import {
  CircleDot,
  Spline,
  FlagTriangleRight,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  Plus,
  Minus,
  Focus,
  Search,
} from 'lucide'
import { el, button, row, field, $, report } from './ui.js'
import { defaults } from './messages.js'
import { pointCommand } from './editing.js'

const glyph = { curve: Spline, cursor: FlagTriangleRight, trigger: CircleDot }
const title = (s) => s[0].toUpperCase() + s.slice(1)
const openSections = new Map()
function section(panel, name, expanded = true) {
  const details = el(panel, 'details')
  details.open = openSections.get(name) ?? expanded
  el(details, 'summary', name)
  details.ontoggle = () => {
    if (details.isConnected) openSections.set(name, details.open)
  }
  return details
}
function selectField(panel, name, value, options, change) {
  const input = el(row(panel, name), 'select')
  input.setAttribute('aria-label', name)
  for (const [key, label] of Object.entries(options)) input.add(new Option(label, key))
  input.value = value
  input.onchange = () => change(input.value)
  return input
}
function coordinates(parent, labels, values, change) {
  const line = row(parent, '')
  labels.forEach((name, i) => {
    const label = el(line, 'label', name)
    const input = el(label, 'input')
    input.type = 'number'
    input.step = 'any'
    input.value = +Number(values[i] ?? 0).toFixed(5)
    input.setAttribute('aria-label', name)
    input.onchange = () => {
      const next = values.slice()
      next[i] = Number(input.value)
      change(next, i)
    }
  })
}
function editor(parent, name, value, change) {
  const node = el(parent, 'textarea')
  node.setAttribute('aria-label', name)
  node.value = value
  node.spellcheck = false
  node.onchange = () => change(node.value.replaceAll('\n', ' '))
  return node
}
function switches(parent, objects, edit) {
  const flags = [
    ['active', 'Active'],
    ['mute', 'Mute'],
    ['solo', 'Solo'],
  ]
  for (const [k, label] of flags) {
    const on = objects.every((o) => o[k])
    const b = button(parent, label, () =>
      edit(objects.map((o) => 'set' + k + ' ' + o.id + ' ' + Number(!on))),
    )
    b.classList.toggle('on', on)
    b.setAttribute('aria-pressed', on)
  }
}
function cursor(panel, o, set, score) {
  const motion = section(panel, 'Motion')
  selectField(
    motion,
    'Curve',
    o.curve,
    Object.fromEntries(score.curves.map((c) => [c.id, c.label || 'Curve ' + c.id])),
    (v) => set('curve', v),
  )
  const speed = row(motion, '')
  const mode = el(speed, 'select')
  mode.setAttribute('aria-label', 'Speed mode')
  mode.add(new Option('Speed', ''))
  mode.add(new Option('Duration', 'auto'))
  mode.value = o.auto ? 'auto' : ''
  const value = el(speed, 'input')
  value.type = 'number'
  value.step = 'any'
  value.value = o.speed
  value.setAttribute('aria-label', o.auto ? 'Duration' : 'Speed')
  value.onchange = () => set('speed', mode.value + ' ' + value.value)
  mode.onchange = () => {
    value.value = o.speed ? +(o.track.length / o.speed).toFixed(5) : 1
    value.onchange()
  }
  field(motion, 'Multiplier', o.factor, (v) => set('speedF', v))
  field(motion, 'Pattern', o.pattern.join(' '), (v) => set('pattern', [o.easing || 0, 0, v].join(' ')))
  const easings = [
    'Linear',
    ...['Quad', 'Cubic', 'Quart', 'Quint', 'Sine', 'Expo', 'Circ'].flatMap((k) =>
      ['In', 'Out', 'InOut', 'OutIn'].map((dir) => dir + ' ' + k),
    ),
  ]
  selectField(motion, 'Easing', o.easing || 0, easings, (v) =>
    set('pattern', [v, 0, ...o.pattern].join(' ')),
  )
  field(
    motion,
    'Offsets',
    (o.offset ?? [0, 0, 'end']).map((v) => (Number.isNaN(v) ? 'end' : v)).join(' '),
    (v) => set('offset', v),
  )
  const plane = section(panel, 'Cursor plane')
  coordinates(plane, ['Width', 'Depth'], [o.width, o.depth], (v, i) => set(i ? 'depth' : 'width', v[i]))
  selectField(
    plane,
    'Triggers',
    o.fire || 'all',
    { all: 'All', group: 'Same group', none: 'None' },
    (v) => set('fire', v),
  )
  const mapping = section(panel, 'Value mapping', false)
  selectField(
    mapping,
    'Bounds',
    o.boundssourcemode?.[0] ?? (o.boundssource ? 3 : 1),
    ['Curve', 'Curve and width', 'Viewport', 'Custom'],
    (v) => set('boundsSourceMode', v),
  )
  field(mapping, 'Source', (o.bounds || []).map((x) => +x.toFixed(3)).join(' '), (v) =>
    set('boundsSource', v),
  )
  field(mapping, 'Target', (o.boundstarget || [0, 1, 0, 1, 0, 1]).join(' '), (v) =>
    set('boundsTarget', v),
  )
}
function curve(panel, o, set, edit) {
  if (o.ellipse) {
    coordinates(section(panel, 'Ellipse'), ['Radius X', 'Radius Y'], o.ellipse, (v) =>
      set('pointsEllipse', v.join(' ')),
    )
  } else if (o.equation) {
    const eq = section(panel, 'Equation')
    const system = o.polar ? 'polar' : 'cartesian'
    selectField(eq, 'Coordinates', system, { cartesian: 'Cartesian', polar: 'Polar' }, (v) =>
      set('equation', v + ' ' + o.equation),
    )
    editor(eq, 'Equation', o.equation, (v) => set('equation', system + ' ' + v))
    field(eq, 'Samples', o.samples || 512, (v) => set('equationNbPoints', v))
    for (const [k, n] of Object.entries(o.params))
      field(eq, k, n, (v) => set('equationParam', k + ' ' + v))
  } else if (o.text) {
    field(panel, 'Text', o.text, (v) => set('pointsTxt', '0.1 Arial ' + v))
  } else {
    const points = section(panel, 'Points')
    const size = row(points, o.points.length + ' points · ' + o.length.toFixed(3) + ' units')
    el(size, 'span', '', 'spacer')
    const add = () => {
      const p = o.points.at(-1) ?? [0, 0, 0]
      set(o.smooth ? 'SmoothPointAt' : 'PointAt', [o.points.length, p[0] + 1, p[1], p[2] || 0].join(' '))
    }
    button(size, 'Add point', add, Plus)
    const list = el(points, 'div', '', 'points')
    function buildPoint(i) {
      const p = o.points[i]
      const line = el(list, 'div', '', 'point')
      const values = [p[0], p[1], p[2] ?? 0]
      coordinates(line, ['X', 'Y', 'Z'], values, (v) => {
        const points = o.points.slice()
        points[i] = [...v, ...p.slice(3)]
        edit([pointCommand({ ...o, points }, i)])
      })
      const remove = button(
        line,
        'Remove point ' + i,
        () => edit(['removePointAt ' + o.id + ' ' + i]),
        Minus,
      )
      remove.disabled = o.points.length <= 2
    }
    o.points.forEach((_, i) => buildPoint(i))
  }
}
let filter = ''
const closed = new Set()
function outliner(score, selection, select, edit, allowed) {
  const panel = $('Objects')
  const y = panel.scrollTop
  panel.replaceChildren()
  const bar = row(panel, '')
  const search = el(bar, 'input')
  search.type = 'search'
  search.placeholder = 'Filter objects'
  search.value = filter
  search.setAttribute('aria-label', 'Filter objects')
  for (const type of ['trigger', 'curve', 'cursor']) {
    const b = button(
      bar,
      'Allow ' + type + ' selection',
      () => {
        allowed[type] = !allowed[type]
        b.classList.toggle('on', allowed[type])
      },
      glyph[type],
    )
    b.classList.toggle('on', allowed[type])
  }
  const list = el(panel, 'div')
  list.id = 'list'
  const groups = new Map()
  for (const o of score.objects.values()) {
    const k = o.group || ''
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(o)
  }
  function draw() {
    list.replaceChildren()
    let rows = 0
    for (const [name, items] of groups) {
      const matches = items.filter((o) =>
        [o.id, o.type, o.group, o.label].join(' ').toLowerCase().includes(filter.toLowerCase()),
      )
      if (!matches.length) continue
      const group = el(list, 'details')
      group.open = !closed.has(name) || !!filter
      group.ontoggle = () => {
        if (group.isConnected && !filter) {
          if (group.open) closed.delete(name)
          else closed.add(name)
        }
      }
      const summary = el(group, 'summary', (name || 'Ungrouped') + '  ·  ' + matches.length)
      const all = button(
        summary,
        'Select group',
        (e) => {
          e.preventDefault()
          select(matches.map((o) => o.id))
        },
        Focus,
      )
      all.className = 'mini'
      for (const o of matches) {
        const line = el(group, 'div', '', 'object')
        const label = title(o.type) + ' ' + o.id + (o.label ? '  ' + o.label : '')
        const b = button(
          line,
          label,
          (e) => {
            const ids = new Set(e.shiftKey ? selection : [])
            if (ids.has(o.id)) ids.delete(o.id)
            else ids.add(o.id)
            select([...ids])
          },
          glyph[o.type],
          label,
        )
        b.classList.toggle('on', selection.has(o.id))
        const active = button(
          line,
          (o.active ? 'Disable ' : 'Enable ') + o.id,
          () => edit(['setActive ' + o.id + ' ' + Number(!o.active)]),
          o.active ? Eye : EyeOff,
        )
        active.className = 'mini'
        for (const k of ['mute', 'solo']) {
          const toggle = button(
            line,
            title(k) + ' ' + o.id,
            () => edit(['set' + k + ' ' + o.id + ' ' + Number(!o[k])]),
            null,
            k[0].toUpperCase(),
          )
          toggle.className = 'mini' + (o[k] ? ' on' : '')
        }
        rows++
      }
    }
    if (!rows) row(list, filter ? 'No matches' : 'No objects')
  }
  search.oninput = () => {
    filter = search.value
    draw()
  }
  draw()
  panel.scrollTop = y
}
export function inspector({
  fire,
  doc,
  score,
  selection,
  select,
  edit,
  remove,
  cloneSelection,
  load,
  allowed,
  render,
}) {
  const info = $('Infos')
  const oldY = info.scrollTop
  info.replaceChildren()
  const objects = [...selection].map((id) => score.objects.get(id)).filter(Boolean)
  const [o] = objects
  if (o) {
    const heading = row(
      info,
      objects.length === 1 ? title(o.type) + ' ' + o.id : objects.length + ' selected',
    )
    el(heading, 'span', '', 'spacer')
    button(heading, 'Duplicate', cloneSelection, Copy)
    button(heading, 'Delete', remove, Trash2)
    const group = section(info, 'Object')
    switches(row(group, ''), objects, edit)
    const set = (prop, v) => edit(objects.map((item) => 'set' + prop + ' ' + item.id + ' ' + v))
    if (objects.length === 1) {
      field(group, 'ID', +o.id, (v) => {
        if (!Number.isInteger(v) || v < 0 || v > 65535 || score.objects.has(String(v)))
          return report('Choose an unused ID from 0 to 65535')
        edit(['setId ' + o.id + ' ' + v], [String(v)])
      })
      field(group, 'Label', o.label ?? '', (v) => set('label', v))
    }
    field(group, 'Group', objects.every((x) => x.group === o.group) ? (o.group ?? '') : '', (v) =>
      set('group', v),
    )
    if (objects.length === 1 && o.type !== 'cursor')
      coordinates(group, ['X', 'Y', 'Z'], o.pos, (v) => set('pos', v.join(' ')))
    field(group, 'Size', o.size, (v) => set('size', v))
    const color = field(
      group,
      'Color',
      '#' + render.color(o),
      (v) => set('color', rgb(v).join(' ') + ' 255'),
      'color',
    )
    color.title = 'Active and inactive color'
    const appearance = section(info, 'Appearance', false)
    for (const [key, cmd, label] of [
      ['color', 'ColorActive', 'Active'],
      ['inactive', 'ColorInactive', 'Inactive'],
      ['multiply', 'ColorMultiply', 'Multiply'],
    ]) {
      const value = o[key]
      const fallback =
        key === 'multiply'
          ? [255, 255, 255, 255]
          : rgba({ ...o, active: key === 'color', multiply: null }, score.colors, render.settings.dark)
      const values = Array.isArray(value) ? value : (score.colors.get(value) ?? fallback)
      paint(appearance, label, values, (parts) => set(cmd, parts.join(' ')))
      if (score.colors.size)
        selectField(
          appearance,
          label + ' palette',
          typeof value === 'string' ? value : '',
          { '': 'Custom', ...Object.fromEntries([...score.colors.keys()].map((k) => [k, k])) },
          (v) => set(cmd, v || values.join(' ')),
        )
    }
    if (objects.length === 1) {
      if (o.type === 'cursor') cursor(info, o, set, score)
      if (o.type === 'curve') curve(info, o, set, edit)
      if (o.type === 'trigger') {
        button(heading, 'Fire trigger', () => fire(o), CircleDot)
        field(group, 'Duration', o.triggeroff ?? 1, (v) => set('triggerOff', v))
        const names = {
          '': 'None',
          syphon: 'Live video',
          ...Object.fromEntries([...score.textures.keys()].map((k) => [k, k])),
        }
        for (const [key, cmd, label] of [
          ['texture', 'textureActive', 'Texture'],
          ['inactiveTexture', 'textureInactive', 'Inactive texture'],
        ]) {
          if (o[key] && !names[o[key]]) names[o[key]] = o[key] + ' · Missing'
          selectField(group, label, o[key] ?? '', names, (v) => set(cmd, v))
        }
      }
      if (o.type !== 'curve') {
        const patterns = section(info, 'Messages')
        editor(patterns, 'Messages', o.message ?? defaults[o.type], (v) => set('message', v || '20,'))
      }
    }
  }
  const overview = section(info, 'Score', !o)
  const stats = row(overview, '')
  for (const type of ['curves', 'cursors', 'triggers']) {
    button(
      stats,
      'Select ' + type,
      () => select(score[type].map((x) => x.id)),
      glyph[type.slice(0, -1)],
      String(score[type].length),
    )
  }
  if (score.warnings.length) el(overview, 'pre', 'Unresolved commands\n' + score.warnings.join('\n'))
  for (const { key, label, value, category } of doc.parameters) {
    field(overview, category + ' · ' + label, doc.values[key] ?? value, (v) =>
      load({ ...doc, values: { ...doc.values, [key]: v } }, 'edit'),
    )
  }
  const view = section(info, 'View', !o)
  coordinates(view, ['X', 'Y', 'Z'], score.view.center, (v) => (score.view.center = v))
  coordinates(view, ['Yaw', 'Pitch', 'Roll'], score.view.rotate, (v) => (score.view.rotate = v))
  const autosize = field(
    view,
    'Fixed size',
    render.settings.autosize,
    (v) => (render.settings.autosize = Number(v)),
    'range',
  )
  autosize.title = 'Trigger and reader size · score units to fixed size'
  autosize.oninput = () => (render.settings.autosize = Number(autosize.value))
  field(view, 'Zoom', score.view.zoom, (v) => (score.view.zoom = Math.max(2, Math.min(2500, v))))
  for (const [key, name] of [
    ['labels', 'Labels'],
    ['snapX', 'Snap X'],
    ['snapY', 'Snap Y'],
  ]) {
    const settings = key === 'labels' ? render.settings : allowed
    const box = field(view, name, '', () => (settings[key] = box.checked), 'checkbox')
    box.checked = settings[key]
  }
  resources(info, score, render, edit)
  info.scrollTop = oldY
  outliner(score, selection, select, edit, allowed)
}
function paint(parent, label, values, change) {
  const picker = field(parent, label, hex(values), (v) => change([...rgb(v), values[3] ?? 255]), 'color')
  const alpha = el(picker.parentElement, 'input')
  alpha.type = 'number'
  alpha.min = 0
  alpha.max = 255
  alpha.value = Math.round(values[3] ?? 255)
  alpha.setAttribute('aria-label', label + ' opacity')
  alpha.title = 'Opacity · 0–255'
  alpha.onchange = () => change([...rgb(picker.value), Math.min(255, Math.max(0, +alpha.value))])
  return picker.parentElement
}
function resources(info, score, render, edit) {
  const colors = section(info, 'Colors', false)
  button(
    row(colors, ''),
    'Register color',
    async () => {
      const key = (await ask('Color name', '', 'Add'))?.trim()
      if (!key) return
      if (/\s/.test(key) || score.colors.has(key)) return report('Use a unique name without spaces')
      edit(['registerColor ' + key + ' 255 255 255 255'])
    },
    Plus,
    'Color',
  )
  for (const [key, values] of score.colors) {
    const line = paint(colors, key, values, (parts) =>
      edit(['registerColor ' + key + ' ' + parts.join(' ')]),
    )
    button(line, 'Remove color ' + key, () => edit(['registerColor ' + key]), Minus)
  }
  const missing = [...score.textures.values()].some((t) => !render.textureUrl(t.file))
  const textures = section(info, 'Textures', missing)
  button(row(textures, ''), 'Import texture', () => $('artwork').click(), Plus, 'Image')
  for (const [key, { file, box }] of score.textures) {
    const line = row(textures, '')
    const src = render.textureUrl(file)
    if (src) {
      const img = el(line, 'img')
      img.src = src
      img.width = 32
      img.height = 26
      img.style.objectFit = 'contain'
    }
    const name = el(line, 'span', key + (src ? '' : ' · Missing') + ' / ' + file, 'spacer')
    name.style.overflowWrap = 'anywhere'
    button(line, 'Remove texture ' + key, () => edit(['registerTexture ' + key]), Minus)
    coordinates(textures, ['Left', 'Top', 'Right', 'Bottom'], box, (v) =>
      edit(['registerTexture ' + key + ' ' + v.join(' ') + ' ' + file]),
    )
  }
}
