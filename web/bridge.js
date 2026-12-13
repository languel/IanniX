// Optional loopback-only message transport for local development and preview servers.
// Hardware endpoints are set in Config, never by a loaded score.
import { createSocket } from 'node:dgram'
import { WebSocketServer } from 'ws'
import { fromBuffer, toBuffer } from 'osc-min'
const local = '127.0.0.1'
import { openPort, port } from './ports.js'
function decode(packet, send) {
  if (packet.oscType === 'bundle') {
    for (const child of packet.elements) decode(child, send)
  } else send({ address: packet.address, args: packet.args.map((a) => a.value) })
}
export function attachBridge(http) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 })
  http.on('upgrade', (req, socket, head) => {
    const protocol = req.url?.match(/^\/iannix\/(osc|udp|tcp|http)$/)?.[1]
    if (!protocol) return
    const host = req.headers.host
    if (
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
      req.headers.origin !== 'http://' + host ||
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(socket.remoteAddress)
    ) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      let udp, destination, channel
      const send = (data) => {
        if (ws.readyState === 1 && ws.bufferedAmount < 1048576) ws.send(JSON.stringify(data))
      }
      function fail(e) {
        send({ error: e.message })
        ws.close()
      }
      ws.on('error', () => ws.terminate())
      ws.on('close', () => {
        channel?.close()
        if (udp) udp.close()
      })
      ws.on('message', (raw) => {
        try {
          const config = JSON.parse(raw)
          if (protocol !== 'osc') {
            if (!channel) channel = openPort(protocol, config, send, fail)
            else if (config.ticket) channel.reply?.(config)
            else if (Array.isArray(config) && config.length <= 4096) {
              for (const message of config) channel.write(message)
            } else throw Error('Invalid message batch')
            return
          }
          if (!udp) {
            destination = port(config.out)
            const input = config.in ? port(config.in) : 0
            udp = createSocket('udp4')
            udp.on('error', fail)
            if (input)
              udp.on('message', (packet, remote) => {
                try {
                  decode(fromBuffer(packet), (data) => send({ ...data, port: remote.port }))
                } catch {
                  send({ warning: 'Invalid OSC packet' })
                }
              })
            udp.bind(input, local, () => send({ ready: true }))
            return
          }
          if (!Array.isArray(config) || config.length > 4096) throw Error('Invalid OSC batch')
          for (const { address, args } of config) {
            if (
              typeof address !== 'string' ||
              !address.startsWith('/') ||
              !Array.isArray(args) ||
              !args.every((a) => typeof a === 'string' || Number.isFinite(a))
            )
              throw Error('Invalid OSC message')
            udp.send(toBuffer({ address, args }), destination, local)
          }
        } catch (e) {
          fail(e)
        }
      })
    })
  })
  http.once('close', () => {
    for (const ws of wss.clients) ws.terminate()
    wss.close()
  })
}
