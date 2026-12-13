import { desktopHelp, desktopCommand, syntaxFor } from './desktop-help.js'
import { Check, Copy, Trash2 } from 'lucide'
import { $, el, button, icon, report } from './ui.js'
import { commands, descriptions, historyFor, snippet, preview, exampleLine } from './command-help.js'

const tips = {
  'Score render':
    'Drag to pan, scroll to zoom, or Option/Alt-drag to rotate. Option/Alt-double-click returns to the top view.',
  'Playback speed': 'Set the playback rate. Use 1 for normal speed.',
  Select: 'Click an object or drag to select a region. Shift extends the selection.',
  Trigger: 'Click to place a trigger. A passing cursor can fire its message.',
  Circle: 'Drag from the center to set the radius.',
  'Smooth curve':
    'Drag freehand or click points. Double-click to finish or return to the first point to close.',
  'Straight curve': 'Click each corner. Double-click to finish or return to the first point to close.',
  Equation: 'Create a damped wave. Change the expressions and parameters in Info.',
  'Add cursor to selected curve':
    'Select a curve, then attach a reader that travels along it during playback.',
  'Add timeline': 'Create a straight path with a cursor that sweeps across the score.',
  'Play selected objects only': 'Limit playback to the current selection.',
  'Lock positions': 'Select objects without moving them.',
  'Frame score or selection':
    'Fit selected objects, or the whole score if nothing is selected. Press F.',
  'Script editor': 'Edit the score in Code. Press ⌘Enter to run the draft.',
  'Audio preview': 'Listen to MIDI messages through the browser synthesizer. Choose voices in Config.',
  Timer: 'Drag the clock to move it. Click × to close it.',
  Inspector: 'Toggle the sidebar. Double-click its divider to hide it or the right edge to reopen it.',
  Grid: 'Show or hide the grid without changing the score.',
  Play: 'Start playback from the current time. Space toggles playback.',
  Pause: 'Hold the current position. Press Space to resume.',
  Rewind: 'Return to the beginning of the score. Shortcut: Home.',
  'Playback time': 'Enter a time in hours, minutes and seconds to seek.',
  'Performance mode': 'Open a separate window for the score.',
  'Show object labels': 'Toggle labels in the score view.',
  'Snap X': 'Snap horizontal positions to the grid.',
  'Snap Y': 'Snap vertical positions to the grid.',
  'IanniX Helper': 'Hover over a tool to see how it works. Edit the score to see its commands.',
}

export function createHelper() {
  const followDesktop = desktopHelp()
  const hint = $('hint')
  function describe(title) {
    const tool = title.replace(/ with cursor$/, '')
    followDesktop(tool)
    let text = tips[tool]
    if (title.startsWith('Allow '))
      text = 'Include this object type in canvas selections and Select All.'
    if (!text) return
    if (tool !== title) text += ' A cursor follows the new path.'
    hint.firstElementChild.textContent = title
    hint.lastElementChild.textContent = text
  }
  describe('IanniX Helper')
  let canvasHint
  function follow(event) {
    clearTimeout(canvasHint)
    if (event.target === $('score')) {
      canvasHint = setTimeout(() => describe('Score render'), 300)
      return
    }
    if (event.target === $('rate')) return describe('Playback speed')
    const control = event.target.closest('header button, footer button, #clock')
    if (control) describe(control.getAttribute('aria-label') || control.title)
  }
  document.addEventListener('pointerover', follow)
  document.addEventListener('focusin', follow)

  function scriptHint(line) {
    const key = line?.match(/\brun\(\s*["'](\w+)/)?.[1].toLowerCase()
    const name = Object.keys(commands).find((k) => k.toLowerCase() === key)
    if (!name) return
    hint.firstElementChild.textContent = name + ' ' + commands[name]
    hint.lastElementChild.textContent = descriptions[name]
    $('Helper').scrollTop = 0
  }
  const search = $('findCommand')
  const list = $('commandList')
  const examples = new Map()
  for (const [name, syntax] of Object.entries(commands)) {
    const item = el(list, 'details')
    el(item, 'summary', name)
    const example = el(item, 'div', '', 'commandExample')
    example.hidden = true
    const code = el(example, 'code')
    examples.set(name, code)
    copyButton(example, 'Copy ' + name + ' example', () => convert(exampleLine(name)))
    el(item, 'code', [name, syntax].join(' '), 'signature')
    el(item, 'div', descriptions[name])
    item.dataset.lookup = item.textContent.toLowerCase()
  }
  search.oninput = () => {
    const term = search.value.trim().toLowerCase()
    let found = 0
    for (const item of list.children) {
      item.hidden = !item.dataset.lookup.includes(term)
      if (!item.hidden) found++
    }
    list.classList.toggle('empty', !found)
  }
  const tools = $('messageTools')
  const format = el(tools, 'select')
  format.setAttribute('aria-label', 'Copy format')
  for (const type of ['Message', 'JavaScript', 'Max', 'Processing']) el(format, 'option', type)
  el(tools, 'span', '', 'spacer')
  const recent = $('recentCommands')
  let history = []
  function clear() {
    history = []
    display()
  }
  function copyButton(parent, label, getText) {
    return button(
      parent,
      label,
      async (event) => {
        const control = event.currentTarget
        try {
          await navigator.clipboard.writeText(getText())
          icon(control, Check)
          setTimeout(() => icon(control, Copy), 1100)
        } catch (error) {
          report(error)
        }
      },
      Copy,
    )
  }
  function convert(line) {
    const port = $('OSC').querySelector('[aria-label="Input port"]').value
    return snippet(line, format.value, port)
  }
  const all = copyButton(tools, 'Copy recent commands', () =>
    history.map(({ line }) => convert(line)).join('\n'),
  )
  const erase = button(tools, 'Clear messages', clear, Trash2)
  format.onchange = () => {
    all.hidden = format.value === 'Max'
    for (const [name, code] of examples) {
      code.parentElement.hidden = format.value === 'Message'
      code.textContent = preview(exampleLine(name), format.value)
    }
    display()
  }
  function display() {
    recent.replaceChildren()
    all.disabled = erase.disabled = !history.length
    if (!history.length) el(recent, 'div', 'No edits yet', 'empty')
    for (const { line } of history.slice().reverse()) {
      const row = el(recent, 'div', '', 'row')
      const body = el(row, 'div')
      const key = line.split(/\s+/)[0].toLowerCase()
      const name = Object.keys(commands).find((k) => k.toLowerCase() === key)
      const native = desktopCommand(key)
      const description = native?.[1] || descriptions[name]
      if (description) el(body, 'div', description, 'commandDescription')
      el(body, 'code', preview(line, format.value))
      if (native || name) {
        const syntax = el(body, 'small', native ? syntaxFor(native) : name + ' ' + commands[name])
        syntax.title = descriptions[name] || description || ''
      }
      copyButton(row, 'Copy ' + line, () => convert(line))
    }
  }
  display()
  return {
    clear,
    scriptHint,
    record(lines) {
      history = historyFor(history, lines)
      display()
    },
  }
}
