import { append } from './document.js'
import { defaultColors, textureBox, textureRect } from './resources.js'
import templates from '../Tools/Templates/_IanniX.txt?raw'
import { rgba, hex, rgb } from './colors.js'
import { ask } from './ui.js'
import { Copy, Trash2, Eye, EyeOff, Plus, Minus, Focus, Search } from 'lucide'
import { el, button, row, field, $, report } from './ui.js'
import { defaults } from './messages.js'
import { pointCommand, resampleCurve } from './editing.js'

import { objects as glyph } from './score-icons.js'
function presets(section) {
  const options = { '': 'Custom' }
  for (const line of templates
    .split('[' + section + ']')[1]
    .split(/\n\[/)[0]
    .split('\n')) {
    const i = line.indexOf('|')
    if (i < 0) continue
    let command = line.slice(0, i).trim()
    // The desktop sinc preset has a removable singularity at the middle sample.
    command = command.replace(
      'sin(3*param3*(8-16*(1-t))*4)/(8-16*(1-t))',
      '((t==0.5)*12*param3+sin(3*param3*(8-16*(1-t))*4)/(8-16*(1-t)+(t==0.5)))',
    )
    options[command] = line.slice(i + 1).trim() || 'Untitled'
  }
  return options
}
const equations = presets('Equations')
const messageTemplates = presets('Messages')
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
function cursor(panel, space, messages, o, set, score) {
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
    value.value = o.speed ? +((o.track?.length || 0) / o.speed).toFixed(5) : 1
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
  const offsets = [0, 1, 2].map((i) => o.offset?.[i] || 0)
  coordinates(motion, ['Initial', 'Start', 'End'], offsets, (v) => set('offset', v.join(' ')))
  field(
    motion,
    'Lock duration',
    !!o.auto,
    (checked) => {
      if (checked === !!o.auto) return
      set('speed', (checked ? 'autolock ' : '') + (o.track?.length || 1) / (o.speed || 1))
    },
    'checkbox',
  )
  const plane = section(space, 'Cursor plane')
  coordinates(plane, ['Width', 'Depth'], [o.width, o.depth], (v, i) => set(i ? 'depth' : 'width', v[i]))
  selectField(
    plane,
    'Triggers',
    o.fire || 'all',
    { all: 'All', group: 'Same group', none: 'None' },
    (v) => set('fire', v),
  )
  const mapping = section(messages, 'Value mapping')
  selectField(
    mapping,
    'Bounds',
    o.boundssourcemode?.[0] ?? (o.boundssource ? 3 : 1),
    ['Curve', 'Curve and width', 'Viewport', 'Custom'],
    (v) => set('boundsSourceMode', v),
  )
  for (const [name, values] of [
    ['Source', o.bounds],
    ['Target', o.boundstarget],
  ]) {
    const bounds = [0, 1, 0, 1, 0, 1].map((v, i) => values?.[i] ?? v)
    row(mapping, name)
    for (const [i, axis] of ['X', 'Y', 'Z'].entries()) {
      coordinates(mapping, [axis + ' min', axis + ' max'], bounds.slice(i * 2, i * 2 + 2), (pair) => {
        bounds.splice(i * 2, 2, ...pair)
        set('bounds' + name, bounds.join(' '))
      })
    }
  }
}
function curve(panel, o, set, edit) {
  const shape = section(panel, 'Geometry')
  if (!o.equation) {
    const size = [o.bounds[1] - o.bounds[0], o.bounds[3] - o.bounds[2]]
    coordinates(shape, ['Width', 'Height'], size, (v) => {
      if (o.ellipse && !o.resize) set('pointsEllipse', v.map((n) => n / 2).join(' '))
      else if (!o.text && !o.resize) {
        // Bake dimensions into the editable points and Bézier handles.
        const factors = v.map((n, i) => (size[i] ? n / size[i] : 1))
        const points = o.points.map((p) =>
          p.map((n, i) => n * (factors[p.length === 7 && i >= 3 ? (i - 3) % 2 : i % 3] ?? 1)),
        )
        edit(points.map((_, i) => pointCommand({ ...o, points }, i)).filter(Boolean))
      } else set('resize', v.join(' '))
    })
    if (!o.ellipse && !o.text)
      field(shape, 'Elasticity', o.elasticity ?? 1, (v) => set('elasticity', Math.max(1, v)))
  }
  const options = row(shape, '')
  const count = el(options, 'input')
  count.type = 'number'
  count.min = 2
  count.max = 32767
  count.value = 50
  count.setAttribute('aria-label', 'Resample point count')
  const mode = el(options, 'select')
  mode.setAttribute('aria-label', 'Resample as')
  for (const name of ['Straight', 'Smooth', 'Triggers']) mode.add(new Option(name, name))
  button(options, 'Resample', () => {
    try {
      edit(resampleCurve(o, +count.value, mode.value))
    } catch (error) {
      report(error)
    }
  })
  if (o.ellipse) {
    coordinates(section(panel, 'Ellipse'), ['Radius X', 'Radius Y'], o.ellipse, (v) =>
      set('pointsEllipse', v.join(' ')),
    )
  } else if (o.equation) {
    const eq = section(panel, 'Equation')
    const params = ['param1', 'param2', 'param3', 'param4', 'param5']
    const reset = params.map((key) => 'setEquationParam ' + o.id + ' ' + key + ' 0.5')
    selectField(eq, 'Template', '', equations, (value) => {
      if (value) edit(['setEquation ' + o.id + ' ' + value, ...reset])
    })
    const system = o.polar ? 'polar' : 'cartesian'
    const selected = system + ' ' + o.equation
    if (equations[selected]) eq.querySelector('select').value = selected
    selectField(eq, 'Coordinates', system, { cartesian: 'Cartesian', polar: 'Polar' }, (v) =>
      set('equation', v + ' ' + o.equation),
    )
    editor(eq, 'Equation', o.equation, (v) => set('equation', system + ' ' + v))
    field(eq, 'Samples', o.samples || 512, (v) => set('equationNbPoints', v))
    for (const k of new Set([...params, ...Object.keys(o.params)])) {
      const input = field(eq, k, o.params[k] ?? 0.5, (v) => set('equationParam', k + ' ' + v))
      const slider = el(input.parentElement, 'input')
      slider.type = 'range'
      slider.min = 0
      slider.max = 1
      slider.step = 0.001
      slider.value = input.value
      slider.setAttribute('aria-label', k + ' slider')
      slider.oninput = () => (input.value = slider.value)
      slider.onchange = () => input.onchange()
    }
    button(row(eq, ''), 'Reset parameters', () => edit(reset))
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
function outliner(score, selection, select, edit, mirrorToggle) {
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
    mirrorToggle(type, button(bar, 'Allow ' + type + ' selection', null, glyph[type]))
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
let activePage = 'General',
  lastSelection = ''
function infoPages(info, selection, single, buildResources) {
  const key = [...selection].join(',')
  if (key !== lastSelection) activePage = single?.type === 'curve' ? '3D Space' : 'General'
  lastSelection = key
  const bar = el(info, 'nav', '', 'infoTabs')
  const pages = {}
  const buttons = {}
  function show(name) {
    activePage = name
    if (name === 'Resources' && !pages.Resources.childElementCount) buildResources(pages.Resources)
    for (const [key, page] of Object.entries(pages)) {
      page.hidden = key !== name
      buttons[key].classList.toggle('on', key === name)
      buttons[key].setAttribute('aria-pressed', key === name)
    }
    info.scrollTop = 0
  }
  for (const name of ['General', '3D Space', 'Time', 'Messages', 'Resources']) {
    pages[name] = el(info, 'div', '', 'infoPage')
    buttons[name] = button(bar, name, () => show(name))
    buttons[name].disabled =
      ['Time', 'Messages'].includes(name) && !['trigger', 'cursor'].includes(single?.type)
  }
  show(buttons[activePage].disabled ? 'General' : activePage)
  return Object.values(pages)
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
  mirrorToggle,
  render,
}) {
  const info = $('Info')
  const oldY = lastSelection === [...selection].join(',') ? info.scrollTop : 0
  const scrolls = ['.points', '.colorList', '.textureTable'].map((sel) => [
    sel,
    info.querySelector(sel)?.scrollTop || 0,
  ])
  info.replaceChildren()
  const objects = [...selection].map((id) => score.objects.get(id)).filter(Boolean)
  const [o] = objects
  const [general, space, time, messages] = infoPages(
    info,
    selection,
    objects.length === 1 ? o : null,
    (panel) => resources(panel, score, render, edit, doc, load, [...selection]),
  )
  if (o) {
    const heading = row(
      info,
      objects.length === 1 ? title(o.type) + ' ' + o.id : objects.length + ' selected',
    )
    info.insertBefore(heading, general)
    el(heading, 'span', '', 'spacer')
    button(heading, 'Duplicate', cloneSelection, Copy)
    button(heading, 'Delete', remove, Trash2)
    const group = section(general, 'Object')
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
      coordinates(section(space, 'Position'), ['X', 'Y', 'Z'], o.pos, (v) => set('pos', v.join(' ')))
    field(group, 'Size', o.size, (v) => set('size', v))
    const color = field(
      group,
      'Color',
      '#' + render.color(o),
      (v) => set('color', rgb(v).join(' ') + ' 255'),
      'color',
    )
    color.title = 'Active and inactive color'
    const appearance = section(general, 'Appearance')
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
      const themeKey =
        '_' + (o.simple ? 'simple_' : '') + o.type + (key === 'color' ? '_active' : '_inactive')
      const linked = typeof value === 'string' ? value : !value && key !== 'multiply' ? themeKey : ''
      const options = {
        '': 'Custom',
        ...Object.fromEntries([...score.colors.keys()].map((k) => [k, k])),
      }
      if (key !== 'multiply') options[themeKey] = 'Theme · ' + themeKey.slice(1)
      if (linked && !options[linked]) options[linked] = linked
      selectField(appearance, label + ' palette', linked, options, (v) =>
        set(cmd, v || values.join(' ')),
      )
    }
    if (objects.length === 1) {
      if (o.type === 'cursor') cursor(time, space, messages, o, set, score)
      if (o.type === 'curve') curve(space, o, set, edit)
      if (o.type === 'trigger') {
        button(heading, 'Fire trigger', () => fire(o), glyph.trigger)
        field(section(time, 'Trigger'), 'Duration', o.triggeroff ?? 1, (v) => set('triggerOff', v))
      }
      if (o.type !== 'curve') {
        const names = {
          '': 'None',
          syphon: 'Live video',
          ...Object.fromEntries(
            [...score.textures.keys()].filter((k) => k !== 'syphon').map((k) => [k, k]),
          ),
        }
        for (const [key, cmd, label] of [
          ['texture', 'textureActive', 'Texture'],
          ['inactiveTexture', 'textureInactive', 'Inactive texture'],
        ]) {
          if (o[key] && !names[o[key]]) names[o[key]] = o[key] + ' · Missing'
          selectField(
            appearance,
            label,
            o[key] ?? o.type + (key === 'texture' ? '_active' : '_inactive'),
            names,
            (v) => set(cmd, v),
          )
        }
      }
      if (o.type !== 'curve') {
        const patterns = section(messages, 'Messages')
        const line = o.message ?? defaults[o.type]
        const interval = o.interval ?? (parseFloat(line) || 0)
        field(patterns, 'Interval (ms)', interval, (v) => set('messageInterval', Math.max(0, v)))
        selectField(patterns, 'Template', '', messageTemplates, (v) => {
          if (v) set('message', interval + ', ' + v)
        })
        editor(patterns, 'Messages', line.replace(/^[^,]*/, String(interval)), (v) => {
          const ms = parseFloat(v)
          edit([
            'setMessage ' + o.id + ' ' + (v || '20,'),
            'setMessageInterval ' + o.id + ' ' + (Number.isFinite(ms) ? Math.max(0, ms) : 20),
          ])
        })
      }
    }
  }
  const overview = section(general, 'Score', !o)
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
  const view = section(space, 'View', !o || o.type === 'trigger')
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
    mirrorToggle(key, field(view, name, '', null, 'checkbox'))
  }
  for (const [sel, y] of scrolls) {
    const node = info.querySelector(sel)
    if (node) node.scrollTop = y
  }
  info.scrollTop = oldY
  outliner(score, selection, select, edit, mirrorToggle)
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
function resources(panel, score, render, edit, doc, load, selectedIds) {
  const textures = section(panel, 'Textures')
  const table = el(textures, 'div', '', 'textureTable')
  const columns = ['Name', 'File', 'X', 'Y', 'Width', 'Height']
  for (const name of columns) el(table, 'b', name)
  async function choose(key, box) {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp'
    input.onchange = async () => {
      const file = input.files[0]
      if (!file) return
      try {
        const bitmap = await createImageBitmap(file)
        bitmap.close()
        const files = new Map(doc.images?.map((f) => [f.name, f]))
        let filename = file.name
        if (
          files.has(filename) &&
          [...score.textures].some(([id, t]) => id !== key && t.file === filename)
        ) {
          let n = 1
          while (files.has(filename)) filename = n++ + '-' + file.name
        }
        files.set(
          filename,
          filename === file.name ? file : new File([file], filename, { type: file.type }),
        )
        const command = 'registerTexture ' + key + ' ' + box.join(' ') + ' ' + filename
        await load(
          { ...doc, images: [...files.values()], source: append(doc.source, [command]) },
          'edit',
          selectedIds,
        )
      } catch (error) {
        report(error)
      }
    }
    input.click()
  }
  for (const [key, { file, box }] of score.textures) {
    const item = el(table, 'div', '', 'textureRow')
    el(item, 'span', key).title = key
    const src = file && render.textureUrl(file)
    const pick = button(
      item,
      'Choose image for ' + key,
      () => choose(key, box),
      null,
      file ? (src ? file : 'Missing · ' + file) : key === 'syphon' ? 'Video' : '…',
    )
    pick.title = file && !src ? 'Missing · ' + file : file || pick.title
    if (src) {
      pick.replaceChildren()
      const img = el(pick, 'img')
      img.src = src
      img.alt = ''
      el(pick, 'span', file)
    }
    const rect = textureRect(box)
    rect.forEach((value, i) => {
      const input = el(item, 'input')
      input.type = 'number'
      input.step = 'any'
      input.value = +value.toFixed(5)
      input.setAttribute('aria-label', key + ' ' + columns[i + 2])
      input.onchange = () => {
        if (!Number.isFinite(input.valueAsNumber)) return
        rect[i] = input.valueAsNumber
        edit(['registerTexture ' + key + ' ' + textureBox(rect).join(' ') + ' ' + file])
      }
    })
    button(item, 'Remove texture ' + key, () => edit(['registerTexture ' + key]), Minus)
  }
  const bar = row(textures, '')
  button(bar, 'Import texture', () => $('artwork').click(), Plus, 'Image')
  button(
    bar,
    'Register texture',
    async () => {
      const key = (await ask('Texture name', '', 'Add'))?.trim()
      if (!key) return
      if (/\s/.test(key) || score.textures.has(key)) return report('Use a unique name without spaces')
      edit(['registerTexture ' + key + ' -1 1 1 -1'])
    },
    Plus,
    'Texture',
  )
  const colors = section(panel, 'Colors')
  const list = el(colors, 'div', '', 'colorList')
  for (const [key, values] of score.colors) {
    const line = paint(list, key, values, (parts) =>
      edit(['registerColor ' + key + ' ' + parts.join(' ')]),
    )
    const swatch = line.querySelector('input')
    swatch.style.setProperty('--alpha', (values[3] ?? 255) / 255)
    const label = el(line, 'span', key)
    label.title = key
    line.firstChild.remove()
    line.insertBefore(label, swatch.nextSibling)
    button(line, 'Remove color ' + key, () => edit(['registerColor ' + key]), Minus)
  }
  const actions = row(colors, '')
  button(
    actions,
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
  button(actions, 'Restore default colors', () => {
    const changes = [...defaultColors].filter(([key, v]) => String(score.colors.get(key)) !== String(v))
    if (changes.length) edit(changes.map(([key, v]) => 'registerColor ' + key + ' ' + v.join(' ')))
  })
}
