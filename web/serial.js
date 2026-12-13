import { $, button, field, row, report } from './ui.js'
export function serial(panel, receive, active) {
  let port,
    reader,
    writer,
    closing = false
  const baud = field(panel, 'Baud rate', 115200, () => {})
  const status = row(panel, '')
  const connect = button(status, 'Choose device', async () => {
    if (port) return disconnect()
    try {
      port = await navigator.serial.requestPort()
      await port.open({ baudRate: +baud.value })
      reader = port.readable.getReader()
      writer = port.writable.getWriter()
      connect.textContent = 'Disconnect'
      baud.disabled = true
      const decoder = new TextDecoder()
      let partial = ''
      while (port && !closing) {
        const { done, value } = await reader.read()
        if (done) break
        const lines = (partial + decoder.decode(value, { stream: true })).split(/\r?\n/)
        partial = lines.pop()
        if (partial.length > 65536) throw Error('Serial input line is too long')
        for (const command of lines)
          if (command.trim()) receive({ command, port: 0, address: '' }, active.checked)
      }
    } catch (e) {
      if (e.name !== 'NotFoundError' && !closing) report(e)
    } finally {
      if (port && !closing) await disconnect()
    }
  })
  async function disconnect() {
    if (closing) return
    closing = true
    try {
      await reader?.cancel().catch(() => {})
      reader?.releaseLock()
      writer?.releaseLock()
      await port?.close().catch(() => {})
    } finally {
      port = reader = writer = undefined
      closing = false
      baud.disabled = false
      connect.textContent = 'Choose device'
    }
  }
  if (!navigator.serial) {
    connect.disabled = true
    connect.textContent = 'Web Serial unavailable'
  }
  const encoder = new TextEncoder()
  let pending = 0
  return {
    write(args) {
      if (!writer || closing || pending >= 128) return
      pending++
      writer
        .write(encoder.encode(args.join(' ').trim() + '\n'))
        .catch(report)
        .finally(() => pending--)
    },
  }
}
