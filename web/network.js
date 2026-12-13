import { $, row, field, button, report, el } from './ui.js'
import { serial } from './serial.js'

export function network(receive) {
  const channels = new Map()
  let oscControl
  function input(protocol, p, control) {
    const args = p.args ?? p.command?.trim().split(/\s+/) ?? []
    return receive(
      [protocol, protocol === 'serial' ? 'serial' : '127.0.0.1', p.port, p.address, args],
      control ? p.command : undefined,
    )
  }
  for (const protocol of ['osc', 'udp', 'tcp', 'http', 'serial']) {
    const name = protocol.toUpperCase()
    const panel = protocol === 'osc' ? $('OSC') : el($('Ports'), 'details')
    if (protocol !== 'osc')
      el(
        panel,
        'summary',
        protocol === 'serial' ? 'Serial' : name + (protocol === 'http' ? ' / WebSocket' : ''),
      )
    if (protocol !== 'serial') row(panel, name + ' · 127.0.0.1')
    const control = field(panel, 'Run incoming commands', '', () => {}, 'checkbox')
    control.checked = protocol === 'osc'
    if (protocol === 'osc') oscControl = control
    if (protocol === 'serial') {
      channels.set(
        'serial',
        serial(panel, (packet, enabled) => input(protocol, packet, enabled), control),
      )
      continue
    }
    let socket,
      connected = false,
      queue = []
    const out =
      protocol === 'tcp'
        ? null
        : field(panel, 'Output port', { osc: 57120, udp: 57121, http: 8080 }[protocol], () => {})
    const port = field(
      panel,
      'Input port',
      { osc: 1234, udp: 1235, tcp: 1236, http: 1237 }[protocol],
      () => {},
    )
    const listen = protocol === 'tcp' ? null : field(panel, 'Receive ' + name, '', () => {}, 'checkbox')
    const raw = protocol === 'tcp' ? field(panel, 'Raw float32', '', () => {}, 'checkbox') : null
    const status = row(panel, 'Disconnected')
    const connect = button(row(panel, ''), 'Connect', () => {
      if (socket) {
        socket.close()
        return
      }
      const ws = (socket = new WebSocket('ws://' + location.host + '/iannix/' + protocol))
      setStatus('Connecting…')
      ws.onopen = () =>
        ws.send(
          JSON.stringify({
            in: !listen || listen.checked ? +port.value : 0,
            out: out ? +out.value : 0,
            raw: raw?.checked,
          }),
        )
      ws.onmessage = (e) => {
        const p = JSON.parse(e.data)
        if (p.ready) {
          connected = true
          setStatus('Connected')
        } else if (p.clients !== undefined) status.textContent = 'Connected · ' + p.clients + ' clients'
        else if (p.error || p.warning) report(p.error || p.warning)
        else if (p.ticket) {
          const result = p.commands
            .map((command) => input(protocol, { ...p, command }, control.checked) ?? '')
            .join('\n')
          ws.send(JSON.stringify({ ticket: p.ticket, result }))
        } else input(protocol, p, control.checked)
      }
      ws.onerror = () => report(name + ' bridge unavailable. Use the local dev or preview server.')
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
      connect.setAttribute('aria-label', connect.textContent)
      for (const el of [port, out, listen, raw]) if (el) el.disabled = !!socket
    }
    channels.set(protocol, {
      write(args, url, time, names) {
        if (!connected || queue.length >= 4096) return false
        let address = url.slice(protocol.length + 3)
        if (protocol !== 'tcp') {
          const match = address.match(/^(ip_out|127\.0\.0\.1|localhost):(port_out|\d+)(\/.*)?$/)
          if (!match || (match[2] !== 'port_out' && +match[2] !== +out.value)) return false
          address = match[3] || '/'
        }
        queue.push({ address, args, time, names: protocol === 'http' ? names : undefined })
        return true
      },
      flush() {
        if (queue.length && socket?.readyState === 1 && socket.bufferedAmount < 1048576)
          socket.send(JSON.stringify(queue))
        queue = []
      },
    })
  }
  return {
    control: () => oscControl.checked,
    send(url, args, time, names) {
      return channels.get(url.split(':')[0])?.write(args, url, time, names)
    },
    flush() {
      for (const channel of channels.values()) channel.flush?.()
    },
  }
}
