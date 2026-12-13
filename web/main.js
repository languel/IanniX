import { parse } from './script.js'
import { connectMidi } from './midi.js'
import { Messages } from './messages.js'
import { network } from './network.js'
import {
  MousePointer2,
  CircleDot,
  Circle,
  Spline,
  PenLine,
  Sigma,
  Play,
  Pause,
  SkipBack,
  Volume2,
  VolumeX,
  Grid2x2,
  Magnet,
  Lock,
  Maximize,
  CodeXml,
  Timer,
  CircleHelp,
  Sun,
  Moon,
  PanelRight,
  FolderOpen,
  Info,
  Shapes,
  Settings2,
  Plus,
  Download,
  FileMusic,
  FlagTriangleRight,
  Undo2,
  Redo2,
  Scan,
  Trash2,
  Activity,
} from 'lucide'
import { createRenderer } from './render.js'
import { prepare } from './engine.js'
import { AudioPreview } from './audio.js'
import { videoSharing } from './video.js'
import { empty, append, compile, serialize } from './document.js'
import { $, el, button, icon, field, row, tabs, report, makeMixer } from './ui.js'
const examples = import.meta.glob('../Examples/*.iannix', {
  query: '?raw',
  eager: true,
  import: 'default',
})
const canvas = $('score'),
  aside = document.querySelector('aside')
const render = await createRenderer(canvas).catch((e) => {
  report(e)
  throw e
})
$('backend').textContent = render.backend
const audio = new AudioPreview()
videoSharing(canvas, render, report)
let doc,
  score,
  selected,
  revision = 0,
  tool = 'Select',
  drag,
  dirty = false
let time = 0,
  playing = false,
  previous = 0,
  frames = 0,
  epoch = 0
const history = [],
  redo = [],
  logs = []
const allowed = { trigger: true, curve: true, cursor: true }
const show = tabs(
  $('tabs'),
  ['Files', 'Infos', 'Objects', 'Config'],
  [FolderOpen, Info, Shapes, Settings2],
)
const configure = tabs($('subtabs'), ['Audio', 'MIDI', 'OSC', 'Video', 'Log'])
const narrow = matchMedia('(max-width:640px)')
aside.hidden = narrow.matches
function inspect(tab) {
  aside.hidden = false
  show(tab)
}
function rebuild() {
  render.build(score, selected)
}
function format(t) {
  const n = Math.floor(t * 1000)
  return (
    [Math.floor(n / 3600000), Math.floor(n / 60000) % 60, Math.floor(n / 1000) % 60]
      .map((v) => String(v).padStart(2, '0'))
      .join(':') +
    '.' +
    String(n % 1000).padStart(3, '0')
  )
}
function seek(t) {
  time = Math.max(0, t)
  audio.panic()
  messages.reset()
  for (const o of score?.triggers ?? []) o.flash = 0
  previous = performance.now()
}
function play(on) {
  if (playing !== on) messages.transport(on ? 'play' : 'stop', time, format(time))
  playing = on
  previous = performance.now()
  icon(playButton, on ? Pause : Play)
  playButton.title = on ? 'Pause' : 'Play'
  playButton.setAttribute('aria-label', playButton.title)
  if (!on) audio.panic()
}
button($('transport'), 'Rewind', () => seek(0), SkipBack)
const playButton = button($('transport'), 'Play', () => play(!playing), Play)
const speaker = button($('transport'), 'Audio preview', toggleAudio, VolumeX)
function mixerChanged() {
  dirty = true
  $('name').textContent = doc.name + ' *'
  doc.mix = audio.serialize()
}
$('bank').onclick = () => $('bankfile').click()
$('bankfile').onchange = async (e) => {
  const file = e.target.files[0]
  if (file) await toggleAudio(null, file)
  e.target.value = ''
}
async function toggleAudio(event, bank) {
  speaker.disabled = $('internal').disabled = $('bank').disabled = true
  $('internal').textContent = 'Loading…'
  try {
    await audio.enable(bank ? true : !audio.enabled, bank)
    if (bank) $('bankname').textContent = bank.name
    makeMixer(audio, mixerChanged)
    icon(speaker, audio.enabled ? Volume2 : VolumeX)
    speaker.classList.toggle('on', audio.enabled)
    $('internal').classList.toggle('on', audio.enabled)
  } catch (e) {
    report(e)
  } finally {
    speaker.disabled = $('internal').disabled = $('bank').disabled = false
    $('internal').textContent = 'Preview'
  }
}
$('internal').onclick = toggleAudio
$('master').oninput = (e) => {
  audio.volume = e.target.value / 100
  audio.apply()
}
$('panic').onclick = () => audio.panic()
$('connect').onclick = async () => {
  try {
    const access = await navigator.requestMIDIAccess()
    connectMidi(access, $('midiIn'), $('output'), audio, receive)
    $('connect').disabled = true
    $('connect').textContent = 'MIDI connected'
  } catch (e) {
    report(e)
  }
}
$('clock').onchange = (e) => {
  const t = e.target.value.split(':').reduce((a, b) => a * 60 + Number(b), 0)
  if (Number.isFinite(t)) seek(t)
  e.target.blur()
}
$('clock').onkeydown = (e) => {
  if (e.key === 'Enter') e.target.blur()
}
$('last').onclick = () => {
  inspect('Config')
  configure('Log')
}
$('clear').onclick = () => {
  logs.length = 0
  $('events').textContent = ''
  $('last').textContent = 'Messages'
}
function log(message) {
  logs.unshift(message)
  if (logs.length > 200) logs.pop()
  $('last').textContent = message
}
let runtime
function receive(packet) {
  const [protocol, , , address, args] = packet
  log('← ' + address + ' ' + args.join(' '))
  runtime?.postMessage({ incoming: packet })
  if (!score || protocol !== 'osc') return
  const cmd = address.replace(/^\/(iannix\/)?/, '')
  if (cmd === 'play') play(true)
  else if (cmd === 'stop' || cmd === 'pause') play(false)
  else if (cmd === 'rewind' || cmd === 'fastrewind') seek(0)
  else if (cmd === 'goto' && Number.isFinite(args[0])) seek(args[0])
  else if (cmd === 'speed' && Number.isFinite(args[0])) $('rate').value = args[0]
  else if (/^(set|add$|remove$|zoom$|center$|rotate$)/i.test(cmd))
    applyIncoming([[cmd, ...args].join(' ')])
}
function applyIncoming(commands) {
  if (!commands.length) return
  try {
    const next = prepare(parse(commands, score))
    messages.attach(next)
    score = next
    rebuild()
  } catch (e) {
    report(e)
  }
}
const osc = network(({ address, args, port }) => receive(['osc', '127.0.0.1', port, address, args]))
const messages = new Messages((url, args) => {
  if (url.startsWith('osc://')) osc.send(url, args)
  if (url.startsWith('midi://')) audio.message(url, args)
  if (!$('Log').hidden || performance.now() - lastLog > 80 || !url.endsWith('/cursor')) {
    log(url + ' ' + args.map((x) => (typeof x === 'number' ? +x.toFixed(4) : x)).join(' '))
    lastLog = performance.now()
  }
})
let lastLog = 0
function tick(now) {
  if (score) {
    if (playing) {
      const next =
        time + (Math.max(0, now - previous) * Math.min(100, Math.max(0, Number($('rate').value)))) / 1000
      try {
        if (messages.advance(time, next, solo.classList.contains('on'), selected))
          render.updateGeometry()
      } catch (e) {
        play(false)
        report(e)
      }
      time = next
    }
    previous = now
    osc.flush()
    render.draw(time)
    if (document.activeElement !== $('clock')) $('clock').value = format(time)
    if ($('timer').open) $('timer').firstChild.textContent = format(time)
    $('zoom').textContent = Number(score.view.zoom.toFixed(1)) + '%'
  }
  frames++
  if (now - epoch > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - epoch)) + ' fps'
    frames = 0
    epoch = now
    if (!$('Log').hidden) $('events').textContent = logs.join('\n')
  }
  requestAnimationFrame(tick)
}
requestAnimationFrame(tick)

async function load(next, mode = 'open', id) {
  let candidate
  const token = ++revision
  $('alert').hidden = true
  try {
    next.seed ??= crypto.getRandomValues(new Uint32Array(1))[0]
    const result = await compile(next.source, next.values, next.seed)
    candidate = result.worker
    if (token !== revision) {
      candidate.terminate()
      return false
    }
    const prepared = prepare(result.score)

    const patterns = new Messages(messages.output)
    patterns.attach(prepared)
    if (mode === 'open') {
      play(false)
      seek(0)
      history.length = redo.length = 0
      $('rate').value = prepared.view.speed.toFixed(3)
      audio.restore(result.mixer)
      makeMixer(audio, mixerChanged)
      $('clear').click()
    } else {
      if (mode === 'edit' || mode === 'script') {
        history.push(doc)
        redo.length = 0
      }
      if (mode === 'script' || mode === 'undo' || mode === 'redo') {
        audio.restore(next.mix ?? result.mixer)
        makeMixer(audio, mixerChanged)
      }
      if (mode === 'undo') {
        redo.push(doc)
        history.pop()
      }
      if (mode === 'redo') {
        history.push(doc)
        redo.pop()
      }
      if (mode !== 'script') prepared.view = score.view
    }
    runtime?.terminate()
    runtime = candidate
    runtime.onmessage = ({ data }) => {
      if (candidate !== runtime) return
      if (data.error) report(data.error)
      else applyIncoming(data.commands)
    }
    runtime.onerror = (e) => report(e.message)
    score = prepared
    Object.assign(messages, patterns)
    doc = next
    dirty = mode !== 'open'
    selected = score.objects.has(id) ? id : undefined
    document.title = 'IanniX / ' + doc.name
    $('name').textContent = doc.name + (dirty ? ' *' : '')
    for (const b of $('tree').querySelectorAll('button'))
      b.classList.toggle('on', b.textContent === doc.name)
    refresh(result.parameters)
    rebuild()
    return true
  } catch (e) {
    if (candidate !== runtime) candidate?.terminate()
    if ($('editor').open) $('error').textContent = e.message
    else report(e)
    return false
  }
}
function openScore(name, source) {
  if (dirty && !confirm('Discard unsaved score changes?')) return
  load({ name, source, values: {} })
  if (narrow.matches) aside.hidden = true
}
function edit(commands, id = selected) {
  return load({ ...doc, source: append(doc.source, commands) }, 'edit', id)
}
function save() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([serialize(doc)], { type: 'text/plain' }))
  a.download = doc.name + '.iannix'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  dirty = false
  $('name').textContent = doc.name
}
button($('filetools'), 'New score', () => openScore('New score', empty), Plus)
button($('filetools'), 'Open score', () => $('file').click(), FolderOpen)
button($('filetools'), 'Save score', save, Download)
$('file').onchange = async (e) => {
  const f = e.target.files[0]
  if (f) {
    let source = await f.text()
    if (/\.nxscore$/i.test(f.name)) source = append(empty, source.split(/\r?\n/).filter(Boolean))
    openScore(f.name.replace(/\.(iannix|js|nxscore)$/i, ''), source)
  }
  e.target.value = ''
}
const folder = el($('tree'), 'details')
folder.open = true
el(folder, 'summary', 'Examples')
for (const [path, source] of Object.entries(examples)) {
  const name = path.split('/').pop().slice(0, -7)
  button(folder, name, () => openScore(name, source), FileMusic, name)
}
function refresh(parameters) {
  const objects = $('Objects'),
    info = $('Infos')
  objects.replaceChildren()
  info.replaceChildren()
  row(info, doc.name)
  for (const k of ['curves', 'cursors', 'triggers']) row(info, k + '  ' + score[k].length)
  if (score.warnings.length) el(info, 'pre', 'Unsupported commands\n' + score.warnings.join('\n'))
  for (const { key, label, value, category } of parameters) {
    field(info, category + ' · ' + label, doc.values[key] ?? value, (v) =>
      load({ ...doc, values: { ...doc.values, [key]: v } }, 'edit'),
    )
  }
  const o = score.objects.get(selected)
  if (o) {
    const title = row(info, o.type + ' ' + o.id)
    el(title, 'span', '', 'spacer')
    button(title, 'Delete', remove, Trash2)
    for (const prop of ['label', 'group'])
      field(info, prop, o[prop] ?? '', (v) => edit(['set' + prop + ' ' + o.id + ' ' + v]))
    if (o.type !== 'cursor')
      o.pos.forEach((x, i) =>
        field(info, 'XYZ'[i], x, (v) => {
          const p = o.pos.slice()
          p[i] = v
          edit(['setPos ' + o.id + ' ' + p.join(' ')])
        }),
      )
    field(info, 'Size', o.size, (v) => edit(['setSize ' + o.id + ' ' + v]))
    if (o.type === 'cursor') {
      field(info, 'Curve', o.curve ?? '', (v) => edit(['setCurve ' + o.id + ' ' + v]))
      field(info, o.auto ? 'Duration' : 'Speed', o.speed, (v) =>
        edit(['setSpeed ' + o.id + ' ' + (o.auto ? 'auto ' : '') + v]),
      )
      for (const k of ['width', 'depth'])
        field(info, k, o[k], (v) => edit(['set' + k + ' ' + o.id + ' ' + v]))
    }
    if (o.type === 'trigger')
      field(info, 'Texture', o.texture ?? '', (v) => edit(['setTexture ' + o.id + ' ' + v]))
    field(info, 'Messages', o.message ?? '', (v) => edit(['setMessage ' + o.id + ' ' + v]))
  }
  const list = el(objects, 'div')
  list.id = 'list'
  for (const item of score.objects.values()) {
    const title = item.type + ' ' + item.id + '   ' + (item.label || item.group || '')
    const b = button(
      list,
      title,
      () => select(item.id),
      { trigger: CircleDot, cursor: FlagTriangleRight, curve: Spline }[item.type],
      title,
    )
    b.classList.toggle('on', item.id === selected)
  }
  doc.parameters = parameters
}
function select(id) {
  selected = id
  refresh(doc.parameters)
  rebuild()
  if (id !== undefined) inspect('Infos')
}
function remove() {
  if (selected === undefined) return
  edit([
    ...score.cursors.filter((c) => c.curve === selected).map((c) => 'remove ' + c.id),
    'remove ' + selected,
  ])
}
const tools = new Map()
function setTool(name) {
  tool = name
  for (const [key, b] of tools) b.classList.toggle('on', key === name)
  canvas.style.cursor = name === 'Select' ? 'default' : 'crosshair'
}
for (const [name, glyph] of [
  ['Select', MousePointer2],
  ['Trigger', CircleDot],
  ['Circle', Circle],
  ['Smooth curve', Spline],
  ['Straight curve', PenLine],
  ['Equation', Sigma],
]) {
  tools.set(
    name,
    button($('tools'), name, () => setTool(tool === name ? 'Select' : name), glyph),
  )
}
setTool('Select')
function toggle(group, name, glyph, on = false, callback) {
  const b = button(
    $(group),
    name,
    () => {
      on = !on
      b.setAttribute('aria-pressed', on)
      b.classList.toggle('on', on)
      callback?.(on)
    },
    glyph,
  )
  b.classList.toggle('on', on)
  b.setAttribute('aria-pressed', on)
  return b
}
const auto = toggle('tools', 'Include cursor with new curves', Activity, true)
function addCursor() {
  const o = score.objects.get(selected)
  if (o?.type !== 'curve') return report('Select a curve first')
  edit(['add cursor auto', 'setCurve current ' + o.id, 'setPattern current 0 0 1'])
}
button($('tools'), 'Add cursor to selected curve', addCursor, FlagTriangleRight)
const solo = toggle('view', 'Play selected objects only', Scan)
const lock = toggle('view', 'Lock positions', Lock)
const snap = toggle('view', 'Snap to grid', Magnet)
toggle('view', 'Grid', Grid2x2, true, (on) => {
  render.settings.grid = on
  rebuild()
})
function undo() {
  if (history.length) load(history.at(-1), 'undo')
}
function forward() {
  if (redo.length) load(redo.at(-1), 'redo')
}
button($('view'), 'Undo', undo, Undo2)
button($('view'), 'Redo', forward, Redo2)
button(
  $('windows'),
  'Fullscreen',
  () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen(),
  Maximize,
)
button(
  $('windows'),
  'Script editor',
  () => {
    $('code').value = serialize(doc)
    $('error').textContent = ''
    $('editor').showModal()
  },
  CodeXml,
)
$('close').onclick = () => $('editor').close()
$('run').onclick = async () => {
  const source = $('code').value
  if (await load({ ...doc, source, values: {}, mix: undefined }, 'script')) $('editor').close()
}
button(
  $('windows'),
  'Timer',
  () => {
    $('timer').show()
  },
  Timer,
)
button($('windows'), 'Help', () => $('help').showModal(), CircleHelp)
for (const id of ['timer', 'help']) $(id).querySelector('button').onclick = () => $(id).close()
const theme = button($('windows'), 'Switch theme', () => applyTheme(!render.settings.dark), Sun)
function applyTheme(dark) {
  render.settings.dark = dark
  document.documentElement.classList.toggle('light', !dark)
  icon(theme, dark ? Sun : Moon)
  localStorage.setItem('iannix.theme', dark ? 'dark' : 'light')
  if (score) rebuild()
}
applyTheme(localStorage.getItem('iannix.theme') !== 'light')
button($('windows'), 'Inspector', () => (aside.hidden = !aside.hidden), PanelRight)
function reset() {
  score.view.rotate = [0, 0, 0]
  score.view.center = [0, 0, 0]
  score.view.zoom = 100
}
$('zoom').onclick = reset
function coords(e) {
  const p = render.mouse(e.clientX, e.clientY)
  if (snap.classList.contains('on')) p.round()
  return [p.x, p.y].map((x) => +x.toFixed(4))
}
canvas.oncontextmenu = (e) => e.preventDefault()
canvas.onwheel = (e) => {
  e.preventDefault()
  if (score) score.view.zoom = Math.min(2500, Math.max(2, score.view.zoom * Math.exp(e.deltaY * 0.001)))
}
canvas.onpointerdown = (e) => {
  if (!score) return
  canvas.setPointerCapture(e.pointerId)
  const rotate = e.button === 2 || e.altKey
  const flat = score.view.rotate.every((x) => !x)
  const start = coords(e)
  let mode = rotate ? 'rotate' : !flat || e.button === 1 ? 'pan' : tool
  if (mode === 'Select') {
    const o = render.pick(render.mouse(e.clientX, e.clientY), time, allowed)
    select(o?.id)
    mode = o ? 'move' : 'pan'
    if (o?.type === 'cursor' || lock.classList.contains('on')) mode = 'none'
  }
  drag = {
    mode,
    start,
    x: e.clientX,
    y: e.clientY,
    points: [start],
    view: structuredClone(score.view),
    initial: score.objects.get(selected)?.pos.slice(),
  }
}
canvas.onpointermove = (e) => {
  if (!score) return
  const p = coords(e)
  $('point').textContent = p.map((v) => v.toFixed(3)).join(' / ')
  if (!drag) return
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y
  const u = drag.view.zoom / (10 * canvas.clientWidth)
  if (drag.mode === 'pan')
    score.view.center = [drag.view.center[0] - dx * u, drag.view.center[1] + dy * u, 0]
  if (drag.mode === 'rotate')
    score.view.rotate = [drag.view.rotate[0] + dx * 0.35, drag.view.rotate[1] + dy * 0.35, 0]
  if (drag.mode === 'Smooth curve') {
    const last = drag.points.at(-1)
    if (Math.hypot(last[0] - p[0], last[1] - p[1]) > u * 5) drag.points.push(p)
  }
  if (drag.mode === 'move') {
    const o = score.objects.get(selected)
    o.pos = drag.initial.map((x, i) => (i === 2 ? x : x + p[i] - drag.start[i]))
    prepare(score)
    render.updateGeometry()
  }
}
canvas.onpointercancel = () => {
  drag = null
}
canvas.onpointerup = (e) => {
  if (!drag) return
  const { mode, start, points, initial } = drag
  drag = null
  const end = coords(e)
  const [x, y] = start,
    dx = end[0] - x,
    dy = end[1] - y
  if (mode === 'move') {
    const o = score.objects.get(selected)
    if (o && o.pos.join() !== initial.join()) edit(['setPos ' + o.id + ' ' + o.pos.join(' ')])
    return
  }
  if (!tools.has(mode)) return
  let id = 1
  while (score.objects.has(String(id))) id++
  const commands = [
    'add ' + (mode === 'Trigger' ? 'trigger' : 'curve') + ' ' + id,
    'setPos current ' + x + ' ' + y,
  ]
  if (mode !== 'Trigger') {
    if (mode === 'Circle') {
      const radius = Math.hypot(dx, dy) || 1
      commands.push('setPointsEllipse current ' + radius + ' ' + radius)
    } else if (mode === 'Equation') {
      commands.push('setEquation current cartesian 2*cos(t*TWO_PI),sin(2*t*TWO_PI),0')
    } else if (mode === 'Smooth curve' && points.length > 1) {
      points
        .slice(1)
        .forEach(([a, b], i) =>
          commands.push('setSmoothPointAt current ' + (i + 1) + ' ' + (a - x) + ' ' + (b - y)),
        )
    } else commands.push('setPointAt current 1 ' + (dx || (!dy ? 2 : 0)) + ' ' + dy)
    if (auto.classList.contains('on'))
      commands.push('add cursor auto', 'setCurve current ' + id, 'setPattern current 0 0 1')
  }
  edit(commands, String(id))
}
window.onkeydown = (e) => {
  if (e.target.matches('input,textarea,select') || document.querySelector('dialog[open]:modal')) return
  const mod = e.ctrlKey || e.metaKey
  const action = mod
    ? {
        0: reset,
        ',': () => inspect('Config'),
        z: e.shiftKey ? forward : undo,
        s: save,
        o: () => $('file').click(),
        c: e.shiftKey ? addCursor : null,
      }[e.key.toLowerCase()]
    : {
        ' ': () => play(!playing),
        Home: () => seek(0),
        Escape: () => setTool('Select'),
        Delete: remove,
        Backspace: remove,
      }[e.key]
  if (action) {
    e.preventDefault()
    action()
  }
}
window.onbeforeunload = (e) => {
  if (dirty) {
    e.preventDefault()
    e.returnValue = true
  }
}
await load({ name: 'New score', source: empty, values: {} })
