import groups from './desktop-help.json'
import { $, el } from './ui.js'

const guide = Object.fromEntries(groups['Desktop guide'])
const nativeCommands = new Map(groups['IanniX Commands'].map((entry) => [entry[0].toLowerCase(), entry]))
const topics = {
  Select: 'Objects selection',
  Trigger: 'Triggers',
  Circle: 'Curves',
  'Smooth curve': 'Curves',
  'Straight curve': 'Curves',
  Equation: 'Curves',
  'Add cursor to selected curve': 'Cursors',
  'Add timeline': 'Timeline',
  'Lock positions': 'Locking objects',
  'Show object labels': 'Objects labels',
  'Script editor': 'Script editor window',
  Timer: 'Timer window',
  Inspector: 'Inspector panel',
  Play: 'Play/pause',
  Pause: 'Play/pause',
  Rewind: 'Fast rewind',
  'Performance mode': 'Performance mode',
  'Playback time': 'Playback',
  'Switch theme': 'Color themes',
  'About IanniX': 'About IanniX',
  'Message log': 'Instantaneous messages log',
  'Audio preview': 'MIDI Interface',
  'Frame score or selection': 'Reset view',
  'Play selected objects only': 'Objects selection',
  'Playback speed': 'Playback speed',
}

export function desktopCommand(key) {
  return nativeCommands.get(key)
}

export function syntaxFor([name, , syntax]) {
  return syntax
    .split('\n')
    .map((part) => (part.startsWith('<') ? name + ' ' + part : part || name))
    .join('\n')
}

export function desktopHelp() {
  const panel = $('desktopHelp')
  const summary = el(panel, 'summary')
  const search = el(panel, 'input')
  search.type = 'search'
  search.placeholder = 'Search desktop help'
  search.setAttribute('aria-label', search.placeholder)
  const section = el(panel, 'select')
  section.setAttribute('aria-label', 'Desktop section')
  const results = el(panel, 'div')
  const article = el(panel, 'article')
  const entries = []
  for (const [group, rows] of Object.entries(groups)) {
    section.add(new Option(group === 'Desktop guide' ? 'Guide' : group, group))
    for (const row of rows) {
      entries.push({ group, row, index: [group, ...row].join(' ').toLowerCase() })
    }
  }
  function showTopic(topic) {
    current.textContent = 'Follow · ' + topic
    summary.textContent = 'Desktop · ' + topic
    article.textContent = guide[topic]
  }
  function browse() {
    const term = search.value.trim().toLowerCase()
    summary.textContent = term
      ? 'Desktop · Search'
      : section.value === 'Desktop guide'
        ? 'Guide'
        : 'Desktop · ' + section.value
    results.replaceChildren()
    article.hidden = true
    section.hidden = !!term
    let previous
    for (const { group, row, index } of entries) {
      if (term ? !index.includes(term) : group !== section.value) continue
      if (term && previous !== group) el(results, 'b', group === 'Desktop guide' ? 'Guide' : group)
      previous = group
      const [name, description, syntax, category] = row
      const item = el(results, 'details')
      el(item, 'summary', name)
      if (category) el(item, 'small', category)
      if (syntax) el(item, 'code', syntaxFor(row))
      if (description) el(item, 'article', description)
    }
    if (!previous) el(results, 'small', 'No matching topics')
  }
  function follow(tool) {
    if (panel.open && (section.value || search.value.trim() || document.activeElement === search)) return
    const topic = tool.startsWith('Allow ') ? 'Objects selection' : topics[tool] || 'Score render'
    showTopic(topic)
    section.value = ''
    search.value = ''
    section.hidden = false
    results.replaceChildren()
    article.hidden = false
  }
  const current = new Option('Current topic', '')
  section.add(current, 0)
  function selectSection() {
    if (section.value) browse()
    else {
      summary.textContent = current.textContent.replace('Follow', 'Desktop')
      results.replaceChildren()
      article.hidden = false
    }
  }
  section.onchange = selectSection
  search.oninput = () => {
    section.hidden = false
    if (search.value.trim()) browse()
    else selectSection()
  }
  follow('')
  return follow
}
