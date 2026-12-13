import { library } from './library.js'
import { inspector } from './inspector.js'
import { interaction } from './interaction.js'
import { duplicate, withCursors, timeline } from './editing.js'
import { ChartNoAxesGantt } from 'lucide'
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
  FileMusic,
  FlagTriangleRight,
  Undo2,
  Redo2,
  Scan,
  Activity,
} from 'lucide'
import { createRenderer } from './render.js'
import { prepare } from './engine.js'
import { AudioPreview } from './audio.js'
import { videoSharing } from './video.js'
import { empty, append, compile, serialize } from './document.js'
import { $, el, button, icon, tabs, report, makeMixer } from './ui.js'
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
let clean,
  doc,
  score,
  revision = 0,
  tool = 'Select',
  dirty = false
let time = 0,
  playing = false,
  previous = 0,
  frames = 0,
  epoch = 0
const history = [],
  redo = [],
  logs = []
const selection = new Set()
const allowed = { snapX: true, snapY: true, trigger: true, curve: true, cursor: true }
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
  render.build(score, selection)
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
        if (messages.advance(time, next, solo.classList.contains('on'), selection))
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
    interactions.draw(score, time)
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
      audio.restore(next.mix ?? result.mixer)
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
    if (doc?.images !== next.images) render.images(next.images)
    doc = next
    if (mode === 'open') clean = { ...doc }
    dirty = !clean || ['source', 'mix', 'values', 'images'].some((k) => doc[k] !== clean[k])
    setIds(Array.isArray(id) ? id : [id])
    document.title = 'IanniX / ' + doc.name
    $('name').textContent = doc.name + (dirty ? ' *' : '')
    files.highlight()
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
async function openScore(next) {
  if (dirty && !confirm('Discard unsaved score changes?')) return
  if ((await load(next)) && narrow.matches) aside.hidden = true
}
function edit(commands, id = [...selection]) {
  return load({ ...doc, source: append(doc.source, commands) }, 'edit', id)
}
function saved(key) {
  if (key === null) {
    for (const item of [doc, ...history, ...redo]) delete item.key
    clean = null
  } else {
    if (key)
      for (const item of [doc, ...history, ...redo]) {
        item.key = key
        item.name = key.split('/').pop()
      }
    clean = { ...doc }
  }
  dirty = !clean
  document.title = 'IanniX / ' + doc.name
  $('name').textContent = doc.name + (dirty ? ' *' : '')
}
const files = library(() => ({ doc, score, render }), openScore, load, edit, saved)
const folder = el($('tree'), 'details')
folder.open = true
el(folder, 'summary', 'Examples')
for (const [path, source] of Object.entries(examples)) {
  const name = path.split('/').pop().slice(0, -7)
  button(folder, name, () => openScore({ name, source, values: {} }), FileMusic, name)
}
function refresh(parameters) {
  doc.parameters = parameters
  inspector({ doc, score, selection, select, edit, remove, cloneSelection, load, allowed, render })
}
function setIds(ids) {
  selection.clear()
  for (const id of ids) if (score.objects.has(id)) selection.add(id)
}
function select(ids) {
  setIds(ids)
  refresh(doc.parameters)
  rebuild()
  if (selection.size && !narrow.matches) inspect('Infos')
}
function remove() {
  if (!selection.size) return
  edit(
    withCursors(score, selection)
      .reverse()
      .map((o) => 'remove ' + o.id),
    [],
  )
}
let clipboard = []
function copy() {
  clipboard = structuredClone(
    withCursors(score, selection).map(({ patterns, track, hits, events, path, dist, ...data }) => data),
  )
}
function paste() {
  if (!clipboard.length) return
  const { commands, ids } = duplicate(clipboard, score.next)
  edit(commands, ids)
}
function cloneSelection() {
  copy()
  paste()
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
  const ids = [...selection].filter((id) => score.objects.get(id)?.type === 'curve')
  if (!ids.length) return report('Select a curve first')
  edit(ids.flatMap((id) => ['add cursor auto', 'setCurve current ' + id, 'setPattern current 0 0 1']))
}
button($('tools'), 'Add cursor to selected curve', addCursor, FlagTriangleRight)
button(
  $('tools'),
  'Add timeline',
  () => {
    setTool('Select')
    const { commands, ids } = timeline(score)
    edit(commands, ids)
  },
  ChartNoAxesGantt,
)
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
let openEditor
button(
  $('windows'),
  'Script editor',
  async () => {
    if (!openEditor) {
      const { scriptEditor } = await import('./editor.js')
      openEditor = scriptEditor(
        () => serialize(doc),
        (source) => load({ ...doc, source, values: {}, mix: undefined }, 'script'),
      )
    }
    openEditor()
  },
  CodeXml,
)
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
const interactions = interaction(
  canvas,
  render,
  () => ({
    score,
    time,
    tool,
    lock: lock.classList.contains('on'),
    snap: snap.classList.contains('on'),
    auto: auto.classList.contains('on'),
  }),
  select,
  edit,
  selection,
  allowed,
)
window.onkeydown = (e) => {
  if (e.target.matches('input,textarea,select') || document.querySelector('dialog[open]:modal')) return
  const mod = e.ctrlKey || e.metaKey
  const action = mod
    ? {
        0: reset,
        ',': () => inspect('Config'),
        z: e.shiftKey ? forward : undo,
        s: () => files.save(e.shiftKey),
        o: () => $('file').click(),
        c: e.shiftKey ? addCursor : copy,
        a: () => select([...score.objects.keys()]),
        v: paste,
        d: cloneSelection,
        x: () => {
          copy()
          remove()
        },
      }[e.key.toLowerCase()]
    : {
        ' ': () => play(!playing),
        Home: () => seek(0),
        Escape: () => {
          interactions.cancel()
          setTool('Select')
          select([])
        },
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

const divider = $('divider')
function resizePanel(width) {
  if (width) aside.style.setProperty('--width', width + 'px')
  else aside.style.removeProperty('--width')
  localStorage.setItem('iannix.width', width || '')
}
resizePanel(Number(localStorage.getItem('iannix.width')))
divider.onpointerdown = (e) => divider.setPointerCapture(e.pointerId)
divider.onpointermove = (e) => {
  if (divider.hasPointerCapture(e.pointerId))
    resizePanel(Math.max(300, Math.min(innerWidth * 0.65, innerWidth - e.clientX)))
}
divider.ondblclick = () => resizePanel(0)
