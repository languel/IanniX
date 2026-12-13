import { createHelper } from './helper.js'
import { ready } from './typeface.js'
import { change, record } from './changes.js'
import { format, frameTime } from './timing.js'
import { library } from './library.js'
import { inspector } from './inspector.js'
import { interaction } from './interaction.js'
import { createObject, duplicate, withCursors, timeline } from './editing.js'
import {
  objects,
  curveIcon,
  addReader,
  timelineIcon,
  filterIcon,
  playSelected,
  labelsIcon,
  snapIcon,
} from './score-icons.js'
import { connectMidi } from './midi.js'
import { Messages } from './messages.js'
import { network } from './network.js'
import {
  MousePointer2,
  Check,
  Play,
  Pause,
  SkipBack,
  Volume2,
  VolumeX,
  Grid2x2,
  Lock,
  Maximize,
  CodeXml,
  X,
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
  Undo2,
  Redo2,
  ScanSearch,
} from 'lucide'
import { createRenderer } from './render.js'
import { prepare } from './engine.js'
import { AudioPreview } from './audio.js'
import { videoSharing } from './video.js'
import { empty, append, compile, serialize } from './document.js'
import { ask, askParameters, confirmAction, $, el, button, icon, tabs, report, makeMixer } from './ui.js'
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
let clean,
  doc,
  score,
  revision = 0,
  tool = 'Select',
  dirty = false
let time = 0,
  playing = false,
  previous = 0,
  started = 0,
  frames = 0,
  epoch = 0
const history = [],
  redo = [],
  logs = []
const selection = new Set()
const allowed = { snapX: false, snapY: false, trigger: true, curve: true, cursor: true }
let editor
const helper = createHelper()
let activeTab
const show = tabs(
  $('tabs'),
  ['Files', 'Info', 'Objects', 'Config', 'Code', 'Helper'],
  [FolderOpen, Info, Shapes, Settings2, CodeXml, CircleHelp],
  (name) => {
    if (name === 'Helper' && activeTab === 'Code') helper.scriptHint(editor?.currentLine)
    activeTab = name
    if (name === 'Code') openEditor().catch(report)
  },
)
const configure = tabs($('subtabs'), ['Audio', 'MIDI', 'OSC', 'Ports', 'Video', 'Log'])
const narrow = matchMedia('(max-width:700px)')
aside.hidden = narrow.matches
narrow.onchange = () => {
  aside.hidden = narrow.matches
}
function inspect(tab) {
  aside.hidden = false
  show(tab)
}
function rebuild(newView = false) {
  render.build(score, selection, newView)
}
function seek(t) {
  time = Math.max(0, t)
  audio.panic()
  messages.reset()
  for (const o of score?.triggers ?? []) o.flash = 0
  started = previous = performance.now()
}
function play(on) {
  if (playing !== on) messages.transport(on ? 'play' : 'stop', time, format(time))
  playing = on
  clock.postMessage(on)
  ports.flush()
  started = previous = performance.now()
  icon(playButton, on ? Pause : Play)
  playButton.title = on ? 'Pause' : 'Play'
  playButton.setAttribute('aria-label', playButton.title)
  if (!on) audio.panic()
}
function rewind() {
  seek(0)
  helper.record(['fastrewind'])
}
function togglePlayback() {
  play(!playing)
  helper.record([playing ? 'play 1' : 'play 0'])
}
button($('transport'), 'Rewind', rewind, SkipBack)
const playButton = button($('transport'), 'Play', togglePlayback, Play)
const speaker = button($('transport'), 'Audio preview', toggleAudio, VolumeX)
function mixerChanged() {
  dirty = true
  $('name').textContent = doc.name + ' *'
  doc.mix = audio.serialize()
  checkpoint()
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
  if (Number.isFinite(t)) {
    seek(t)
    helper.record(['goto ' + t])
  }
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
function receive(packet, command) {
  const [protocol, , , address, args] = packet
  log('← ' + address + ' ' + args.join(' '))
  runtime?.postMessage({ incoming: packet })
  if (!score) return
  if (protocol !== 'osc' && !command) return
  if (protocol === 'osc' && !ports.control()) return
  const [key, ...params] = command ? command.trim().split(/\s+/) : [address, ...args]
  const cmd = key.replace(/^\/(iannix\/)?/, '').toLowerCase()
  const value = Number(params[0])
  if (cmd === 'play') runActions([['play', ...params]])
  else if (cmd === 'stop' || cmd === 'pause') play(false)
  else if (cmd === 'rewind' || cmd === 'fastrewind') seek(0)
  else if (cmd === 'goto') {
    if (Number.isFinite(value)) seek(value)
    return time
  } else if (cmd === 'speed') {
    if (Number.isFinite(value)) $('rate').value = value
    return $('rate').value
  } else if (cmd === 'title') return doc.name
  else if (cmd === 'viewport') return [canvas.clientWidth, canvas.clientHeight].join(' ')
  else if (['zoom', 'center', 'rotate'].includes(cmd) && !params.length)
    return [score.view[cmd]].flat().join(' ')
  else if (/^set/.test(cmd) && params.length === 1) {
    const o = score.objects.get(String(params[0]))
    if (o) return [o[cmd.slice(3)] ?? ''].flat().join(' ')
  } else if (/^(set|add$|remove$|zoom$|center$|rotate$|trig$|clear$|register)/i.test(cmd)) {
    applyIncoming([[cmd, ...params].join(' ')], true)
    if (cmd === 'add') return score.current
  }
}
let inspectorUpdate,
  lastRemoteEdit = 0
function applyIncoming(commands, persist = false) {
  if (!commands.length) return
  try {
    const next = change(score, commands, time)
    const patterns = new Messages(messages.output)
    patterns.attach(next)
    if (persist) {
      const source = record(doc.source, commands)
      if (source !== doc.source) {
        const now = performance.now()
        if (!lastRemoteEdit || now - lastRemoteEdit > 500) history.push(doc)
        lastRemoteEdit = now
        redo.length = 0
        doc = { ...doc, source }
        dirty = true
        checkpoint()
        $('name').textContent = doc.name + ' *'
      }
    }
    messages.reset()
    Object.assign(messages, patterns)
    score = next
    setIds([...selection])
    rebuild()
    if (!inspectorUpdate)
      inspectorUpdate = setTimeout(() => {
        inspectorUpdate = null
        refresh(doc.parameters)
      }, 80)
    runActions(next.actions)
  } catch (e) {
    report(e)
  }
}
function runActions(actions) {
  for (const [cmd, ...args] of actions) {
    const value = Number(args[0])
    if (cmd === 'goto' && Number.isFinite(value)) seek(value)
    if (cmd === 'fastrewind') seek(0)
    if (cmd === 'play') {
      if (Number.isFinite(value) && value) $('rate').value = value
      play(value !== 0)
    }
    if (cmd === 'stop') play(false)
    if (cmd === 'trig') messages.trigger(score.objects.get(args[0]), time)
    if (cmd === 'log') log(args.join(' '))
    if (cmd === 'sendmessage') messages.send(args.join(' '), time)
  }
  ports.flush()
}
const ports = network(receive)
const messages = new Messages((url, args, at, names) => {
  const sent = ports.send(url, args, at, names)
  if (!sent && url === 'tcp://') return
  if (url.startsWith('midi://')) audio.message(url, args)
  if (
    (!$('Config').hidden && !$('Log').hidden) ||
    performance.now() - lastLog > 80 ||
    !(url.endsWith('/cursor') || url === 'tcp://')
  ) {
    log(url + ' ' + args.map((x) => (typeof x === 'number' ? +x.toFixed(4) : x)).join(' '))
    lastLog = performance.now()
  }
})
let lastLog = 0
const clock = new Worker(new URL('./clock.js', import.meta.url), { type: 'module' })
let geometryChanged = false
$('rate').onchange = () => helper.record(['speed ' + playbackRate()])
function playbackRate() {
  return Math.min(100, Math.max(0, Number($('rate').value)))
}
clock.onmessage = () => {
  clock.postMessage('ack')
  if (!score || !playing) return
  const now = performance.now()
  const delta = (Math.max(0, now - previous) * playbackRate()) / 1000
  previous = now
  try {
    if (delta && messages.advance(time, time + delta, solo.classList.contains('on'), selection))
      geometryChanged = true
    time += delta
    ports.flush()
  } catch (e) {
    play(false)
    report(e)
  }
}
function tick(now) {
  if (score) {
    if (geometryChanged) {
      render.updateGeometry()
      geometryChanged = false
    }
    ports.flush()
    const displayTime = playing ? frameTime(time, previous, now, playbackRate(), started) : time
    render.draw(displayTime)
    interactions.draw(score, displayTime)
    if (document.activeElement !== $('clock')) $('clock').value = format(time)
    if ($('timer').open) $('timerValue').textContent = format(time)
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

async function load(next, mode = 'open', id, recovery) {
  let candidate
  const token = ++revision
  $('alert').hidden = true
  try {
    next.seed ??= crypto.getRandomValues(new Uint32Array(1))[0]
    const configure = !recovery && (mode === 'open' || mode === 'script')
      ? async ({ title, parameters }) => {
          if (token !== revision) return null
          const answers = await askParameters(title || next.name, parameters, next.values)
          if (answers) next.values = answers
          return answers
        }
      : undefined
    const result = await compile(next.source, next.values, next.seed, configure)
    if (!result) return false
    candidate = result.worker
    if (token !== revision) {
      candidate.terminate()
      return false
    }
    for (const o of result.score.objects.values()) if (o.seek) o.seek.at = 0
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
    lastRemoteEdit = 0
    score = prepared
    messages.reset()
    Object.assign(messages, patterns)
    if (doc?.images !== next.images) render.images(next.images)
    doc = next
    if (mode === 'open') {
      editor?.reset()
      helper.clear()
    }
    if (mode === 'open') clean = recovery?.dirty ? null : { ...doc }
    dirty = !clean || ['source', 'mix', 'values', 'images'].some((k) => doc[k] !== clean[k])
    setIds(Array.isArray(id) ? id : [id])
    document.title = 'IanniX / ' + doc.name
    $('name').textContent = doc.name + (dirty ? ' *' : '')
    files.highlight()
    refresh(result.parameters)
    rebuild(mode === 'open')
    if (!recovery) {
      if (mode === 'open' || mode === 'script') runActions(score.actions)
      if (mode !== 'script') checkpoint()
    }
    return true
  } catch (e) {
    if (candidate !== runtime) candidate?.terminate()
    if (mode === 'script') $('error').textContent = e.message
    else report(e)
    return false
  }
}
async function openScore(next) {
  interactions.finish()
  if ((dirty || editor?.dirty) && !(await confirmAction('Discard unsaved score and script changes?', 'Discard'))) return
  if ((await load(next)) && narrow.matches) aside.hidden = true
}
function edit(commands, id = [...selection]) {
  if (!commands.length) return
  try {
    const next = change(score, commands, time)
    const patterns = new Messages(messages.output)
    patterns.attach(next)
    history.push(doc)
    redo.length = 0
    lastRemoteEdit = 0
    doc = { ...doc, source: append(doc.source, commands) }
    dirty = true
    $('name').textContent = doc.name + ' *'
    score = next
    messages.reset()
    Object.assign(messages, patterns)
    setIds(Array.isArray(id) ? id : [id])
    refresh(doc.parameters)
    rebuild()
    helper.record(commands)
    checkpoint()
    return true
  } catch (e) {
    report(e)
    return false
  }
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
  checkpoint()
  document.title = 'IanniX / ' + doc.name
  $('name').textContent = doc.name + (dirty ? ' *' : '')
}
let recoveryPending = false
let recoveryRevision = 0
function checkpoint() {
  const { parameters, ...entry } = doc
  const version = ++recoveryRevision
  recoveryPending = true
  files.checkpoint({ doc: entry, dirty, draft: editor?.draft }).then(
    () => {
      if (version === recoveryRevision) recoveryPending = false
    },
    (error) => report('Could not save the recovery copy. ' + error.message),
  )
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
  $('scriptName').textContent = doc.name
  editor?.sync()
  inspector({
    fire: (o) => {
      messages.trigger(o, time)
      helper.record(['trig ' + o.id])
    },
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
  })
}
function setIds(ids) {
  selection.clear()
  for (const id of ids) if (score.objects.has(id)) selection.add(id)
}
function select(ids) {
  setIds(ids)
  refresh(doc.parameters)
  rebuild()
  if (selection.size && !narrow.matches && (($('Code').hidden && $('Helper').hidden) || aside.hidden)) inspect('Info')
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
let activeTool,
  auto = false
function setTool(name, withCursor = false, control = pointer) {
  activeTool?.classList.remove('on')
  activeTool = control
  activeTool.classList.add('on')
  auto = withCursor
  tool = name
  canvas.style.cursor = name === 'Select' ? 'default' : 'crosshair'
}
function drawingButton(group, mode, glyph, withCursor = false) {
  const label = mode + (withCursor ? ' with cursor' : '')
  const b = button(
    $(group),
    label,
    () => {
      const again = activeTool === b
      interactions.finish()
      if (again) return setTool('Select')
      if (mode === 'Equation') {
        setTool('Select')
        const id = String(score.next)
        if (edit(createObject(mode, id, [0, 0], null, [], withCursor), [id]) && $('Helper').hidden) inspect('Info')
        return
      }
      setTool(mode, withCursor, b)
    },
    glyph,
  )
  if (mode === 'Smooth curve' || mode === 'Straight curve')
    b.title =
      label +
      ' · ' +
      (mode === 'Smooth curve' ? 'Drag or click points' : 'Click points') +
      ' · Double-click or Esc to finish'
  return b
}
const pointer = drawingButton('tools', 'Select', MousePointer2)
drawingButton('tools', 'Trigger', objects.trigger)
for (const name of ['Circle', 'Smooth curve', 'Straight curve', 'Equation']) {
  drawingButton('tools', name, curveIcon(name, true), true)
  drawingButton('plainCurves', name, curveIcon(name, false))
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
function addCursor() {
  interactions.finish()
  const ids = [...selection].filter((id) => score.objects.get(id)?.type === 'curve')
  if (!ids.length) return report('Select a curve first')
  edit(ids.flatMap((id) => ['add cursor auto', 'setCurve current ' + id, 'setPattern current 0 0 1']))
}
button($('readers'), 'Add cursor to selected curve', addCursor, addReader)
button(
  $('readers'),
  'Add timeline',
  () => {
    interactions.finish()
    setTool('Select')
    const { commands, ids } = timeline(score)
    edit(commands, ids)
  },
  timelineIcon,
)
const solo = toggle('filters', 'Play selected objects only', playSelected)
// Toolbar and inspector edit the same flags. Reflect changes without
// rebuilding the outliner or disturbing an active search.
const switches = new Map()
function sharedToggle(group, key, name, glyph, settings = allowed) {
  const control = toggle(group, name, glyph, settings[key], (on) => {
    settings[key] = on
    const mirror = switches.get(key).mirror
    if (mirror?.type === 'checkbox') mirror.checked = on
    else mirror?.setAttribute('aria-pressed', on)
  })
  switches.set(key, { control })
}
function mirrorToggle(key, element) {
  const item = switches.get(key)
  item.mirror = element
  const on = item.control.getAttribute('aria-pressed') === 'true'
  if (element.type === 'checkbox') {
    element.checked = on
    element.onchange = () => item.control.click()
  } else {
    element.setAttribute('aria-pressed', on)
    element.onclick = () => item.control.click()
  }
}
for (const type of ['trigger', 'curve', 'cursor'])
  sharedToggle('filters', type, 'Allow ' + type + ' selection', filterIcon(type))
const lock = toggle('view', 'Lock positions', Lock)
sharedToggle('view', 'labels', 'Show object labels', labelsIcon, render.settings)
for (const axis of ['X', 'Y']) sharedToggle('view', 'snap' + axis, 'Snap ' + axis, snapIcon(axis))
toggle('view', 'Grid', Grid2x2, true, (on) => {
  render.settings.grid = on
  rebuild()
})
button($('view'), 'Frame score or selection', () => render.fit(time, selection), ScanSearch)
function undo() {
  if (interactions.undoPoint()) return
  if (history.length) load(history.at(-1), 'undo')
}
function forward() {
  if (redo.length) load(redo.at(-1), 'redo')
}
button($('history'), 'Undo', undo, Undo2)
button($('history'), 'Redo', forward, Redo2)
button(
  $('windows'),
  'Fullscreen',
  () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen(),
  Maximize,
)
videoSharing(canvas, render, report)
async function snapshot() {
  const value = await ask(
    'Snapshot scale',
    '2',
    'Download',
    canvas.clientWidth + ' × ' + canvas.clientHeight + ' pixels at 1×',
  )
  if (value === null) return
  try {
    const blob = await render.snapshot(time, Number(value))
    const a = document.createElement('a')
    a.download = doc.name + ' ' + format(time).replaceAll(':', '-') + '.png'
    a.href = URL.createObjectURL(blob)
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  } catch (e) {
    report(e)
  }
}
$('snapshot').onclick = snapshot
async function openEditor(draft) {
  interactions.finish()
  const { scriptEditor } = await import('./editor.js')
  editor ??= scriptEditor(
    () => serialize({ ...doc, values: {} }),
    (source) => load({ ...doc, source, mix: undefined }, 'script'),
    checkpoint,
    draft,
  )
  if (!$('Code').hidden && !aside.hidden) editor.focus()
}
button($('windows'), 'Script editor', () => inspect('Code'), CodeXml)
button(
  $('windows'),
  'Timer',
  () => {
    timerFace.textContent = format(time)
    timer.show()
    if (timer.contains(document.activeElement)) document.activeElement.blur()
    constrainTimer(timer.style.left ? timer.offsetLeft : (innerWidth - timer.offsetWidth) / 2)
  },
  Timer,
)
button($('windows'), 'IanniX Helper', () => inspect('Helper'), CircleHelp)
$('aboutButton').onclick = () => $('about').showModal()
for (const link of $('about').querySelectorAll('a')) {
  link.target = '_blank'
  link.rel = 'noopener'
}
for (const id of ['timer', 'about']) {
  const close = $(id).querySelector('button')
  close.className = 'icon'
  close.title = 'Close ' + id
  close.setAttribute('aria-label', close.title)
  icon(close, X)
  close.onclick = () => $(id).close()
}
const timer = $('timer')
const timerFace = $('timerValue')
let timerDrag
function constrainTimer(x = timer.offsetLeft, y = timer.offsetTop) {
  timer.style.left = Math.max(0, Math.min(x, innerWidth - timer.offsetWidth)) + 'px'
  timer.style.top = Math.max(0, Math.min(y, innerHeight - timer.offsetHeight)) + 'px'
}
timerFace.onpointerdown = (e) => {
  if (e.button !== 0 || timerDrag) return
  e.preventDefault()
  timerFace.setPointerCapture(e.pointerId)
  timerDrag = { id: e.pointerId, x: e.clientX - timer.offsetLeft, y: e.clientY - timer.offsetTop }
}
timerFace.onpointermove = (e) => {
  if (timerDrag?.id === e.pointerId) constrainTimer(e.clientX - timerDrag.x, e.clientY - timerDrag.y)
}
timerFace.onlostpointercapture = () => {
  timerDrag = null
}
window.addEventListener('resize', () => {
  if (timer.open) constrainTimer()
})
el($('windows'), 'i')
const theme = button($('windows'), 'Switch theme', () => applyTheme(!render.settings.dark), Sun)
function applyTheme(dark) {
  render.settings.dark = dark
  document.documentElement.classList.toggle('light', !dark)
  icon(theme, dark ? Sun : Moon)
  localStorage.setItem('iannix.theme', dark ? 'dark' : 'light')
  if (score) rebuild()
}
applyTheme(localStorage.getItem('iannix.theme') !== 'light')
function toggleInspector() {
  aside.hidden = !aside.hidden
}
button($('windows'), 'Inspector', toggleInspector, PanelRight)
function reset() {
  render.topView()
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
    auto,
  }),
  select,
  edit,
  selection,
  allowed,
  () => setTool('Select'),
)
button($('draftTools'), 'Finish curve (Enter)', interactions.finish, Check)
button($('draftTools'), 'Discard curve', interactions.discard, X)
$('filetools').addEventListener('click', interactions.finish, true)
window.onkeydown = (e) => {
  if (
    e.defaultPrevented ||
    e.target.closest('#Code') ||
    (e.target.closest('#Helper') && e.key === ' ') ||
    e.target.matches('input,textarea,select') ||
    document.querySelector('dialog[open]:modal')
  )
    return
  const mod = e.ctrlKey || e.metaKey
  if (mod && e.key.toLowerCase() === 'c' && !window.getSelection().isCollapsed) return
  if (interactions.drawing) {
    if (['Escape', 'Enter', 'Backspace', 'Delete'].includes(e.key)) {
      e.preventDefault()
      if (e.key === 'Escape' || e.key === 'Enter') interactions.finish()
      else interactions.undoPoint()
      return
    }
    if (mod && e.key.toLowerCase() === 's') interactions.finish()
  }
  const action = mod
    ? {
        0: reset,
        p: e.shiftKey ? snapshot : () => $('share').click(),
        ',': () => inspect('Config'),
        z: e.shiftKey ? forward : undo,
        s: () => files.save(e.shiftKey),
        o: () => $('file').click(),
        c: e.shiftKey ? addCursor : copy,
        a: () => select([...score.objects.values()].filter((o) => allowed[o.type]).map((o) => o.id)),
        v: paste,
        d: cloneSelection,
        x: () => {
          copy()
          remove()
        },
      }[e.key.toLowerCase()]
    : {
        ' ': togglePlayback,
        Home: rewind,
        f: () => render.fit(time, selection),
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
  if (recoveryPending || interactions.drawing) {
    e.preventDefault()
    e.returnValue = true
  }
}
resizePanel(Number(localStorage.getItem('iannix.width')))
await ready
const recovery = await files.recover().catch((error) => {
  report(error)
  return null
})
if (recovery?.doc && await load(recovery.doc, 'open', undefined, recovery)) {
  if (recovery.draft) await openEditor(recovery.draft)
} else {
  // Leave a failed recovery intact until the user opens or edits another score.
  await load({ name: 'New score', source: empty, values: {} }, 'open', undefined, {})
  if (recovery) report('Could not restore the last score. Open a saved copy from Files.')
}

const divider = $('divider')
function resizePanel(width) {
  if (width) aside.style.setProperty('--width', width + 'px')
  else aside.style.removeProperty('--width')
  localStorage.setItem('iannix.width', width || '')
}
divider.onpointerdown = (e) => divider.setPointerCapture(e.pointerId)
divider.onpointermove = (e) => {
  if (divider.hasPointerCapture(e.pointerId))
    resizePanel(Math.max(300, Math.min(innerWidth * 0.65, innerWidth - e.clientX)))
}
divider.ondblclick = toggleInspector
$('inspectorEdge').ondblclick = toggleInspector
