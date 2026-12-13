import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
} from '@codemirror/view'
import { EditorState } from '@codemirror/state'
import { javascript } from '@codemirror/lang-javascript'
import { highlightSelectionMatches, searchKeymap, openSearchPanel } from '@codemirror/search'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
  HighlightStyle,
} from '@codemirror/language'
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete'
import { tags } from '@lezer/highlight'
import { $, button, icon } from './ui.js'
import { Search, RotateCcw, Maximize2, Minimize2 } from 'lucide'
const commands = {
  add: 'curve | cursor | trigger · id',
  remove: 'id',
  clear: '',
  setGroup: 'id group',
  setLabel: 'id text',
  setPos: 'id x y z',
  setSize: 'id size',
  setCurve: 'id curve',
  setPointAt: 'id index x y z',
  setSmoothPointAt: 'id index x y z',
  setPointsEllipse: 'id rx ry',
  setPointsTxt: 'id scale font text',
  setEquation: 'id cartesian | polar x, y, z',
  setEquationParam: 'id name value',
  setEquationNbPoints: 'id count',
  setSpeed: 'id [auto] value',
  setPattern: 'id easing 0 1 -1',
  setWidth: 'id width',
  setDepth: 'id depth',
  setOffset: 'id initial start end',
  setMessage: 'id interval, url arguments',
  setTriggerOff: 'id duration',
  setBoundsSource: 'id xmin xmax ymin ymax',
  setBoundsTarget: 'id xmin xmax ymin ymax',
  setColor: 'id r g b a',
  setColorHue: 'id h s v a',
  setTexture: 'id texture',
  setActive: 'id 0 | 1',
  setMute: 'id 0 | 1',
  setSolo: 'id 0 | 1',
  center: 'x y z',
  rotate: 'yaw pitch roll',
  zoom: 'percent',
  speed: 'rate',
}
const styles = HighlightStyle.define([
  { tag: tags.comment, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: tags.keyword, color: 'var(--keyword)' },
  { tag: [tags.number, tags.bool], color: 'var(--number)' },
  { tag: tags.string, color: 'var(--string)' },
  { tag: tags.function(tags.variableName), color: 'var(--fn)' },
])
function complete(ctx) {
  const word = ctx.matchBefore(/run\(\s*["']\w*/)
  if (!word) return null
  return {
    from: ctx.pos - word.text.match(/\w*$/)[0].length,
    options: Object.entries(commands).map(([label, detail]) => ({ label, detail, type: 'function' })),
  }
}
export function scriptEditor(getDoc, apply, checkpoint, draft) {
  let view,
    saved,
    running = false
  function dirty() {
    return view && view.state.doc.toString() !== saved
  }
  function status() {
    const changed = dirty()
    revert.disabled = !changed || running
    $('Code').classList.toggle('draft', changed)
  }
  function reset(initial) {
    saved = initial?.base ?? getDoc()
    $('error').textContent = ''
    const state = EditorState.create({ doc: initial?.text ?? saved, extensions })
    if (view) view.setState(state)
    else view = new EditorView({ state, parent: $('code') })
    status()
  }
  async function run() {
    if ($('run').disabled) return
    $('error').textContent = ''
    if (
      saved !== getDoc() &&
      !confirm(
        'The score has changed since you started editing. Replace those changes with this script?',
      )
    )
      return
    running = true
    status()
    $('run').disabled = true
    const source = view.state.doc.toString()
    try {
      if (await apply(source)) {
        saved = source
        checkpoint()
        $('error').textContent = 'Applied'
        $('error').className = 'ok'
      } else {
        $('error').className = ''
        const line = Number($('error').textContent.match(/Line (\d+)/)?.[1])
        if (line && line <= view.state.doc.lines) {
          const pos = view.state.doc.line(line)
          view.dispatch({ selection: { anchor: pos.from, head: pos.to }, scrollIntoView: true })
        }
      }
      if (!$('Code').hidden) view.focus()
    } finally {
      running = false
      status()
      $('run').disabled = false
    }
  }
  $('run').onclick = run
  $('run').disabled = false
  button($('editorTools'), 'Find', () => openSearchPanel(view), Search)
  const revert = button(
    $('editorTools'),
    'Revert script',
    () => {
      if (confirm('Discard unapplied script changes?')) {
        reset()
        checkpoint()
      }
    },
    RotateCcw,
  )
  const expand = button(
    $('editorTools'),
    'Expand editor',
    () => {
      const wide = $('Code').classList.toggle('expanded')
      expand.title = wide ? 'Restore editor width' : 'Expand editor'
      expand.setAttribute('aria-label', expand.title)
      icon(expand, wide ? Minimize2 : Maximize2)
    },
    Maximize2,
  )
  const extensions = [
    lineNumbers(),
    highlightActiveLine(),
    highlightActiveLineGutter(),
    drawSelection(),
    foldGutter(),
    history(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    javascript(),
    syntaxHighlighting(styles),
    highlightSelectionMatches(),
    autocompletion({ override: [complete] }),
    keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          run()
          return true
        },
      },
      ...closeBracketsKeymap,
      ...completionKeymap,
      ...searchKeymap,
      ...foldKeymap,
      ...defaultKeymap,
      ...historyKeymap,
      indentWithTab,
    ]),
    EditorState.tabSize.of(4),
    EditorView.contentAttributes.of({ 'aria-label': 'Score script' }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        checkpoint()
        status()
        $('error').textContent = ''
        $('error').className = ''
      }
    }),
  ]
  reset(draft)
  return {
    get draft() {
      return dirty() ? { base: saved, text: view.state.doc.toString() } : undefined
    },
    get dirty() {
      return dirty()
    },
    reset,
    sync() {
      if (!running && !dirty() && saved !== getDoc()) reset()
    },
    focus() {
      view.requestMeasure()
      view.focus()
    },
  }
}
