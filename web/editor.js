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
import { $, button } from './ui.js'
import { Search, Maximize2 } from 'lucide'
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
export function scriptEditor(getDoc, apply) {
  const dialog = $('editor')
  let view, saved
  function close() {
    if (view.state.doc.toString() !== saved && !confirm('Discard unapplied script changes?')) return
    dialog.close()
  }
  async function run() {
    if ($('run').disabled) return
    $('error').textContent = ''
    $('run').disabled = true
    const source = view.state.doc.toString()
    try {
      if (await apply(source)) {
        saved = source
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
      view.focus()
    } finally {
      $('run').disabled = false
    }
  }
  $('run').onclick = run
  $('close').onclick = close
  dialog.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  dialog.onclose = () => {
    view?.destroy()
    view = null
  }
  button($('editorTools'), 'Find', () => openSearchPanel(view), Search)
  button($('editorTools'), 'Expand editor', () => dialog.classList.toggle('expanded'), Maximize2)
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
        $('error').textContent = ''
        $('error').className = ''
      }
    }),
  ]
  return () => {
    saved = getDoc()
    $('error').textContent = ''
    dialog.showModal()
    view = new EditorView({ doc: saved, extensions, parent: $('code') })
    view.focus()
  }
}
