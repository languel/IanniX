export function decodeMidi([status, a, b]) {
  const channel = (status & 15) + 1
  switch (status >> 4) {
    case 8:
      return ['note', [channel, a, 0]]
    case 9:
      return ['note', [channel, a, b]]
    case 10:
      return ['aftertouch', [channel, a, b]]
    case 11:
      return ['cc', [channel, a, b]]
    case 12:
      return ['pgm', [channel, a]]
    case 13:
      return ['pressure', [channel, a]]
    case 14:
      return ['bend', [channel, a + (b << 7)]]
  }
}
export function connectMidi(access, input, output, audio, receive) {
  let current
  function refresh(select, ports) {
    const keep = select.value
    select.replaceChildren(new Option('Off', ''))
    for (const p of ports.values()) select.add(new Option(p.name, p.id))
    if (ports.has(keep)) select.value = keep
  }
  function inputs() {
    if (current) current.onmidimessage = null
    current = access.inputs.get(input.value)
    if (current)
      current.onmidimessage = (e) => {
        const packet = decodeMidi(e.data)
        if (packet) receive(['midi', current.name, 0, ...packet])
      }
  }
  function outputs() {
    const next = access.outputs.get(output.value)
    if (next !== audio.output) {
      audio.panic()
      audio.output = next
    }
  }
  input.onchange = inputs
  output.onchange = outputs
  access.onstatechange = () => {
    refresh(input, access.inputs)
    refresh(output, access.outputs)
    inputs()
    outputs()
  }
  access.onstatechange()
}
