import {
  FileMusic,
  FolderOpen,
  Plus,
  Download,
  Save,
  FilePlus2,
  ImagePlus,
  Trash2,
  FolderInput,
  Type,
} from 'lucide'
import { el, button, $, report, ask, confirmAction } from './ui.js'
import { empty, append, serialize, importedParameters } from './document.js'
import { svgCommands } from './vector.js'

function database() {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open('iannix', 1)
    db.onupgradeneeded = () => db.result.createObjectStore('scores')
    db.onsuccess = () => resolve(db.result)
    db.onerror = () => reject(db.error)
  })
}
export function sourceFor(name, text) {
  return /\.nxscore$/i.test(name) ? append(empty, text.split(/\r?\n/).filter(Boolean)) : text
}
export function library(get, open, load, edit, saved) {
  const local = el($('tree'), 'details')
  local.open = true
  const db = database()
  async function query(method, ...args) {
    const store = await db
    return new Promise((resolve, reject) => {
      const tx = store.transaction('scores', method.startsWith('get') ? 'readonly' : 'readwrite')
      const request = tx.objectStore('scores')[method](...args)
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  }
  function safe(fn) {
    return async (...args) => {
      try {
        await fn(...args)
      } catch (e) {
        report(e)
      }
    }
  }
  function highlight() {
    const { doc } = get()
    for (const b of $('tree').querySelectorAll('button'))
      b.classList.toggle('on', doc?.key ? b.dataset.key === doc.key : b.textContent === doc?.name)
  }
  // User scores always have string keys. Reserve a numeric key for crash/reload recovery.
  const recoveryKey = 0
  async function list() {
    const keys = await query('getAllKeys', IDBKeyRange.lowerBound(''))
    local.replaceChildren()
    el(local, 'summary', 'On this device')
    const folders = new Map([['', local]])
    for (const key of keys) {
      const parts = key.split('/'),
        name = parts.pop()
      let parent = local,
        path = ''
      for (const part of parts) {
        path += '/' + part
        if (!folders.has(path)) {
          const folder = el(parent, 'details')
          folder.open = true
          el(folder, 'summary', part)
          folders.set(path, folder)
        }
        parent = folders.get(path)
      }
      const line = el(parent, 'div', '', 'entry')
      const b = button(
        line,
        name,
        safe(async () => {
          const entry = await query('get', key)
          if (!entry) throw Error('Score is no longer available')
          await open({ ...entry, key })
        }),
        FileMusic,
        name,
      )
      b.dataset.key = key
      b.title = key
      button(
        line,
        'Delete ' + key,
        safe(async () => {
          if (!(await confirmAction('Delete “' + key + '” from this browser?', 'Delete'))) return
          await query('delete', key)
          if (get().doc.key === key) saved(null)
          await list()
        }),
        Trash2,
      )
    }
    if (!keys.length)
      button(local, 'Save a local copy', () => save(true), FilePlus2, 'Save a local copy')
    highlight()
  }
  const save = safe(async (copy = false) => {
    const { doc } = get()
    let key = doc.key
    if (copy || !key) {
      const name = await ask(
        'Score name',
        (key || doc.name) + (copy && key ? ' copy' : ''),
        'Save',
        'Use / for folders in this browser.',
      )
      if (!name?.trim()) return
      key = name
        .split('/')
        .map((part) => part.trim())
        .filter(Boolean)
        .join('/')
      if (!key) return
      if ((await query('get', key)) && !(await confirmAction('Replace “' + key + '”?', 'Replace')))
        return
    }
    const entry = { ...doc, name: key.split('/').pop() }
    delete entry.parameters
    await query('put', entry, key)
    if (doc === get().doc) saved(key)
    local.open = true
    await list()
  })
  function download() {
    const { doc } = get()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([serialize(doc)], { type: 'text/plain' }))
    a.download = doc.name + '.iannix'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    if (!doc.images?.length && !doc.key) saved(undefined)
  }
  const imports = el($('tree'), 'details')
  imports.hidden = true
  const read = safe(async (files) => {
    const images = files.filter((f) => /\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name))
    const sources = files.filter((f) => /\.(iannix|nxscore|js)$/i.test(f.name))
    if (sources.length) {
      const loadFile = safe(async (f) => {
        const folder = (f.webkitRelativePath || '').slice(0, -f.name.length)
        await open({
          name: f.name.replace(/\.[^.]+$/, ''),
          ...importedParameters(sourceFor(f.name, await f.text())),
          images: images.filter((i) => i.webkitRelativePath.startsWith(folder)),
        })
      })
      if (sources.length === 1) return loadFile(sources[0])
      imports.hidden = false
      imports.open = true
      imports.replaceChildren()
      el(imports, 'summary', files[0].webkitRelativePath?.split('/')[0] || 'Imported files')
      for (const f of sources)
        button(imports, f.name, () => loadFile(f), FileMusic, f.name).title =
          f.webkitRelativePath || f.name
      return
    }
    for (const f of files.filter((f) => /\.svg$/i.test(f.name))) {
      const text = await f.text()
      const { commands, ids } = svgCommands(
        text,
        get().score.next,
        (Math.min($('score').clientWidth, $('score').clientHeight) * 0.8) / get().render.unit,
      )
      await edit(commands, ids)
    }
    if (images.length) {
      const { doc, score } = get()
      const assets = new Map(doc.images?.map((i) => [i.name, i]))
      const commands = []
      for (const f of images) {
        const bitmap = await createImageBitmap(f)
        const size =
          (Math.min($('score').clientWidth, $('score').clientHeight) * 0.4) /
          get().render.unit /
          Math.max(bitmap.width, bitmap.height)
        const w = bitmap.width * size,
          h = bitmap.height * size
        bitmap.close()
        assets.set(f.name, f)
        if ([...score.textures.values()].some((t) => t.file === f.name)) continue
        const name = images.length === 1 ? 'background' : f.name.replace(/\s/g, '_')
        commands.push(['registerTexture', name, -w, h, w, -h, f.name].join(' '))
      }
      await load({ ...doc, images: [...assets.values()], source: append(doc.source, commands) }, 'edit')
    }
    if (!images.length && !files.some((f) => /\.svg$/i.test(f.name)))
      throw Error('Choose an IanniX score, SVG or image file')
  })
  for (const id of ['file', 'folder', 'artwork'])
    $(id).onchange = (e) => {
      const files = Array.from(e.target.files)
      e.target.value = ''
      if (files.length) read(files)
    }
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer.types.includes('Files')) e.preventDefault()
  })
  window.addEventListener('drop', (e) => {
    if (!e.dataTransfer.files.length) return
    e.preventDefault()
    if (!document.querySelector('dialog:modal')) read([...e.dataTransfer.files])
  })
  const bar = $('filetools')
  button(bar, 'New score', () => open({ name: 'New score', source: empty, values: {} }), Plus)
  button(bar, 'Open score', () => $('file').click(), FolderOpen)
  button(bar, 'Open folder', () => $('folder').click(), FolderInput)
  button(bar, 'Import SVG or background image', () => $('artwork').click(), ImagePlus)
  button(
    bar,
    'Add text curve',
    async () => {
      const text = await ask('Text to trace', '', 'Trace')
      if (!text) return
      const id = String(get().score.next)
      edit(['add curve ' + id, 'setPointsTxt current 0.1 Arial ' + text], [id])
    },
    Type,
  )
  button(bar, 'Save in browser', () => save(), Save)
  button(bar, 'Save as a copy', () => save(true), FilePlus2)
  button(bar, 'Download .iannix', download, Download)
  safe(list)()
  return {
    save,
    download,
    highlight,
    recover: () => query('get', recoveryKey),
    checkpoint: (entry) => query('put', entry, recoveryKey),
  }
}
