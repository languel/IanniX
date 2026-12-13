import { $, row, field, button, report } from './ui.js'
export function network(receive) {
  const panel = $('OSC')
  row(panel, 'OSC · 127.0.0.1')
  let socket,
    connected = false,
    queue = []
  const out = field(panel, 'Output port', 57120, () => {})
  const input = field(panel, 'Input port', 1234, () => {})
  const listen = field(panel, 'Receive OSC', '', () => {}, 'checkbox')
  const status = row(panel, 'Disconnected')
  const connect = button(row(panel, ''), 'Connect', () => {
    if (socket) {
      socket.close()
      return
    }
    const ws = (socket = new WebSocket('ws://' + location.host + '/iannix/osc'))
    setStatus('Connecting…')
    ws.onopen = () => ws.send(JSON.stringify({ in: listen.checked ? +input.value : 0, out: +out.value }))
    ws.onmessage = (e) => {
      const packet = JSON.parse(e.data)
      if (packet.ready) {
        connected = true
        setStatus('Connected')
      } else if (packet.error || packet.warning) report(packet.error || packet.warning)
      else receive(packet)
    }
    ws.onerror = () => report('OSC bridge unavailable. Use the local dev or preview server.')
    ws.onclose = () => {
      socket = null
      connected = false
      queue = []
      setStatus('Disconnected')
    }
  })
  function setStatus(text) {
    status.textContent = text
    connect.textContent = socket ? 'Disconnect' : 'Connect'
    for (const el of [input, out, listen]) el.disabled = !!socket
  }
  return {
    send(url, args) {
      if (!connected || queue.length >= 4096) return
      const match = url.match(/^osc:\/\/(ip_out|127\.0\.0\.1|localhost):(port_out|\d+)(\/.*)$/)
      if (!match || (match[2] !== 'port_out' && +match[2] !== +out.value)) return
      queue.push({ address: match[3], args })
    },
    flush() {
      if (queue.length && socket?.readyState === 1 && socket.bufferedAmount < 1048576)
        socket.send(JSON.stringify(queue))
      queue = []
    },
  }
}
