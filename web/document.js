export const empty = `function askUserForParameters() {}
function makeWithScript() {
    run("clear");
}
function madeThroughGUI() {
//GUI: NEVER EVER REMOVE THIS LINE
//GUI: NEVER EVER REMOVE THIS LINE
}
function madeThroughInterfaces() {
//INTERFACES: NEVER EVER REMOVE THIS LINE
//INTERFACES: NEVER EVER REMOVE THIS LINE
}
function alterateWithScript() {}
function onIncomingMessage() {}
`
export function append(source, commands) {
  const lines = commands.map((c) => '    run(' + JSON.stringify(c) + ');').join('\n') + '\n'
  const marker = '//GUI: NEVER EVER REMOVE THIS LINE'
  const ix = source.lastIndexOf(marker)
  if (ix !== -1 && ix !== source.indexOf(marker)) return source.slice(0, ix) + lines + source.slice(ix)
  if (/function\s+madeThroughGUI\s*\(/.test(source))
    return source.replace(
      /(function\s+madeThroughGUI\s*\([^)]*\)\s*\{)/,
      '$1\n' + marker + '\n' + lines + marker + '\n',
    )
  return source + '\nfunction madeThroughGUI() {\n' + marker + '\n' + lines + marker + '\n}\n'
}
export function compile(source, values, seed) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    function finish(result) {
      clearTimeout(timer)
      if (result.error) {
        worker.terminate()
        reject(new Error(result.error))
      } else resolve({ ...result, worker })
    }
    const timer = setTimeout(() => finish({ error: 'Score took too long to load' }), 7000)
    worker.onerror = (e) => finish({ error: e.message || 'Score worker failed' })
    worker.onmessage = (e) => finish(e.data)
    worker.postMessage({ source, values, seed })
  })
}
export function serialize(doc) {
  let source = doc.source
  if (Object.keys(doc.values ?? {}).length) {
    const data = Object.entries(doc.values).filter(([k]) => /^[a-zA-Z_$][\w$]*$/.test(k))
    const lines = data.map(([k, v]) => '    ' + k + ' = ' + JSON.stringify(v) + ';').join('\n')
    source = source.replace(
      /(function\s+makeWithScript\s*\([^)]*\)\s*\{)/,
      (match) => match + '\n' + lines,
    )
  }
  if (doc.mix) {
    const line = '    if (nx.restoreMixer) nx.restoreMixer("' + doc.mix + '");'
    if (!source.includes('//GUI: NEVER EVER REMOVE THIS LINE')) source = append(source, [])
    const ix = source.lastIndexOf('//GUI: NEVER EVER REMOVE THIS LINE')
    const before = source
      .slice(0, ix)
      .replace(/^\s*if\s*\(nx.restoreMixer\)\s*nx.restoreMixer\("[\d,]+"\);$/gm, '')
    source = before + line + '\n' + source.slice(ix)
  }
  return source
}
