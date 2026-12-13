import { voices } from './voices.js'
import { createElement } from 'lucide'
export const $ = (id) => document.getElementById(id)
export function el(parent, tag, content = '', classes = '') {
  const item = document.createElement(tag)
  item.className = classes
  item.textContent = content
  parent.append(item)
  return item
}
export const row = (parent, label) => el(parent, 'div', label, 'row')
export function icon(button, glyph) {
  button.replaceChildren(createElement(glyph))
}
export function button(parent, title, action, glyph, label = '') {
  const b = el(parent, 'button', '', glyph && !label ? 'icon' : '')
  b.title = title
  b.setAttribute('aria-label', title)
  if (glyph) icon(b, glyph)
  if (label || !glyph) b.append(label || title)
  b.onclick = action
  return b
}
export function field(
  parent,
  label,
  value,
  onchange,
  type = typeof value === 'number' ? 'number' : 'text',
) {
  const input = el(row(parent, label), 'input')
  input.type = type
  input.value = value
  input.setAttribute('aria-label', label)
  if (type === 'number') input.step = 'any'
  input.onchange = () => onchange(type === 'number' ? Number(input.value) : input.value)
  return input
}
export function tabs(parent, names, glyphs = [], onShow) {
  function show(name) {
    names.forEach((id, i) => {
      $(id).hidden = id !== name
      parent.children[i].classList.toggle('on', id === name)
    })
    onShow?.(name)
  }
  names.forEach((id, i) => button(parent, id, () => show(id), glyphs[i], id))
  show(names[0])
  return show
}
export function report(e) {
  $('alert').hidden = false
  $('alert').textContent = e.message || String(e)
  $('alert').onclick = () => ($('alert').hidden = true)
}
export function makeMixer(audio, changed) {
  const apply = () => {
    audio.apply()
    changed()
  }
  const meters = []
  audio.activity = (i) => {
    const b = meters[i]
    clearTimeout(b.timer)
    b.classList.add('on')
    b.timer = setTimeout(() => b.classList.remove('on'), 110)
  }
  for (const key of ['reverb', 'chorus']) {
    $(key).value = audio[key]
    $(key).oninput = () => {
      audio[key] = Number($(key).value)
      apply()
    }
  }
  const mix = $('mixer')
  mix.replaceChildren()
  for (const name of ['Ch', 'Voice', 'Level', 'Pan', 'M', 'S']) el(mix, 'span', name)
  audio.channels.forEach((ch, i) => {
    const meter = button(mix, String(i + 1), () => audio.note(i + 1, i === 9 ? 36 : 60, 96, 0.5, false))
    meter.disabled = !audio.enabled
    meters.push(meter)
    const select = el(mix, 'select')
    select.title = 'Preview voice, channel ' + (i + 1)
    el(select, 'option', i === 9 ? 'Drum kit' : 'Score').value = 0
    if (i !== 9)
      voices.forEach((name, index) => {
        el(select, 'option', name).value = index + 1
      })
    select.value = ch.voice
    select.onchange = () => {
      ch.voice = Number(select.value)
      apply()
    }
    for (const key of ['level', 'pan']) {
      const input = el(mix, 'input')
      input.type = 'range'
      input.max = '127'
      input.value = ch[key]
      input.title = key + ' ' + (i + 1)
      input.oninput = () => {
        ch[key] = Number(input.value)
        apply()
      }
    }
    for (const key of ['mute', 'solo']) {
      const b = button(
        mix,
        key + ' ' + (i + 1),
        () => {
          ch[key] = !ch[key]
          apply()
          b.classList.toggle('on', ch[key])
        },
        null,
        key[0].toUpperCase(),
      )
      b.classList.toggle('on', ch[key])
    }
  })
}

export function ask(title, value, action, hint = '') {
  return new Promise((resolve) => {
    const dialog = el(document.body, 'dialog', '', 'ask')
    const form = el(dialog, 'form')
    form.method = 'dialog'
    const label = el(form, 'label', title)
    const input = el(label, 'input')
    input.value = value
    input.required = true
    input.setAttribute('aria-label', title)
    input.autocomplete = 'off'
    if (hint) el(form, 'small', hint)
    const actions = el(form, 'div')
    const cancel = button(actions, 'Cancel', () => dialog.close())
    cancel.type = 'button'
    const ok = button(actions, action)
    ok.type = 'submit'
    ok.value = 'ok'
    dialog.onclose = () => {
      resolve(dialog.returnValue === 'ok' ? input.value : null)
      dialog.remove()
    }
    dialog.showModal()
    input.select()
  })
}
