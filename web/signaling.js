import { WebSocketServer } from 'ws'

// Local, ephemeral rendezvous only. Video travels directly between WebRTC peers.
export function attachSignaling(server) {
  const rooms = new Map()
  const hub = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  server.on('upgrade', (req, socket, head) => {
    const match = req.url?.match(/^\/iannix\/video\/([a-f0-9-]{36})\/(publish|watch)$/)
    if (!match) return
    const host = req.headers.host
    if (
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
      req.headers.origin !== 'http://' + host ||
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(socket.remoteAddress)
    ) {
      socket.destroy()
      return
    }
    hub.handleUpgrade(req, socket, head, (ws) => {
      const [, key, role] = match
      const send = (peer, msg) => {
        if (peer?.readyState === 1) peer.send(JSON.stringify(msg))
      }
      ws.on('error', () => ws.terminate())
      if (role === 'publish') {
        if (rooms.has(key)) return ws.close(4001)
        const viewers = new Map()
        rooms.set(key, { ws, viewers })
        ws.on('message', (data) => {
          try {
            const { id, offer, ice } = JSON.parse(data)
            send(viewers.get(id), { offer, ice })
          } catch {
            ws.close(4002)
          }
        })
        ws.on('close', () => {
          rooms.delete(key)
          for (const peer of viewers.values()) peer.close(4003)
        })
      } else {
        const room = rooms.get(key)
        if (!room || room.viewers.size >= 8) return ws.close(4004)
        const id = crypto.randomUUID()
        room.viewers.set(id, ws)
        send(room.ws, { id, join: true })
        ws.on('message', (data) => {
          try {
            const { answer, ice } = JSON.parse(data)
            send(room.ws, { id, answer, ice })
          } catch {
            ws.close(4002)
          }
        })
        ws.on('close', () => {
          room.viewers.delete(id)
          send(room.ws, { id, leave: true })
        })
      }
    })
  })
  server.once('close', () => {
    for (const peer of hub.clients) peer.terminate()
    hub.close()
  })
}
