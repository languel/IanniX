import { createServer as tcpServer } from 'node:net'
import { createServer as httpServer, get as request } from 'node:http'
import { createSocket } from 'node:dgram'
import { WebSocketServer } from 'ws'
import { SaxesParser } from 'saxes'

const local = '127.0.0.1'
export function port(value) {
  if (!Number.isInteger(value) || value < 1 || value > 65535)
    throw Error('Choose a port from 1 to 65535')
  return value
}
function xml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
export function encodeTCP({ address, args, time }, raw) {
  if (raw)
    return Buffer.concat(
      args.map((v) => {
        if (typeof v === 'string' && (v.trim() === '' || !Number.isFinite(+v))) return Buffer.from(v)
        const f = Buffer.alloc(4)
        f.writeFloatLE(+v)
        return f
      }),
    )
  return (
    '<OSCPACKET TIME="' +
    xml(time) +
    '"><MESSAGE NAME="/' +
    xml(address) +
    '">' +
    args
      .map(
        (a) => '<ARGUMENT TYPE="' + (typeof a === 'number' ? 'f' : 's') + '" VALUE="' + xml(a) + '"/>',
      )
      .join('') +
    '</MESSAGE></OSCPACKET>\0'
  )
}
function acceptTCP(socket, raw, received) {
  let pending = Buffer.alloc(0)
  socket.on('error', () => socket.destroy())
  socket.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk])
    if (pending.length > 262144) return socket.destroy()
    if (raw) {
      const args = []
      while (pending.length >= 4) {
        args.push(pending.readFloatLE())
        pending = pending.subarray(4)
      }
      if (args.length) received({ port: socket.remotePort, address: 'tcp_raw', args })
      return
    }
    let index
    while ((index = pending.indexOf(0)) >= 0) {
      const packet = pending.subarray(0, index)
      pending = pending.subarray(index + 1)
      if (!packet.length) continue
      let address = ''
      try {
        const parser = new SaxesParser()
        parser.on('doctype', () => {
          throw Error('No DTD')
        })
        parser.on('opentag', ({ name, attributes }) => {
          if (name.toUpperCase() === 'MESSAGE') address = attributes.NAME || ''
          if (name.toUpperCase() === 'ARGUMENT')
            received({
              port: socket.remotePort,
              address,
              command: String(attributes.VALUE ?? '').replaceAll('%20', ' '),
            })
        })
        parser.write(packet.toString()).close()
      } catch {
        received({ warning: 'Invalid XML packet' })
      }
    }
  })
}
export function openPort(protocol, config, send, fail) {
  const target = config.out ? port(config.out) : 0
  const input = config.in ? port(config.in) : 0
  const ready = () => send({ ready: true })
  const clients = new Set()
  function track(socket) {
    clients.add(socket)
    send({ clients: clients.size })
    socket.on('close', () => {
      clients.delete(socket)
      send({ clients: clients.size })
    })
  }
  if (protocol === 'udp') {
    if (!target) throw Error('Missing UDP destination')
    const udp = createSocket('udp4')
    udp.on('error', fail)
    if (input)
      udp.on('message', (data, r) => {
        for (const command of data.toString().split(/[;\r\n]+/))
          if (command.trim()) send({ command, port: r.port, address: '' })
      })
    udp.bind(input, local, ready)
    return {
      close: () => udp.close(),
      write: ({ args }) => udp.send(args.join(' ').trim() + ';\n', target, local),
    }
  }
  if (protocol === 'tcp') {
    if (!input) throw Error('Missing TCP port')
    const server = tcpServer({ allowHalfOpen: false }, (socket) => {
      track(socket)
      acceptTCP(socket, config.raw, send)
    })
    server.maxConnections = 16
    server.on('error', fail)
    server.listen(input, local, ready)
    return {
      close() {
        for (const socket of clients) socket.destroy()
        server.close()
      },
      write(message) {
        if (!clients.size) return
        const bytes = encodeTCP(message, config.raw)
        for (const socket of clients) if (socket.writableLength < 1048576) socket.write(bytes)
      },
    }
  }
  if (protocol !== 'http' || (!target && !input)) throw Error('Choose an input or output port')
  const requests = new Set()
  const replies = new Map()
  let id = 0
  function incoming(commands, address, port, reply) {
    if (replies.size >= 64) return reply('Busy')
    const ticket = ++id
    const timer = setTimeout(() => done('Timed out'), 3000)
    function done(value) {
      clearTimeout(timer)
      replies.delete(ticket)
      reply(value)
    }
    replies.set(ticket, done)
    send({ ticket, commands, address, port })
  }
  const server = httpServer((req, res) => {
    if (!allowed(req) || req.method !== 'GET') {
      res.writeHead(403)
      res.end()
      return
    }
    const url = new URL('http://' + local + req.url)
    const commands = [...url.searchParams.values()]
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
    incoming(commands, url.pathname, req.socket.remotePort, (v) => res.end(String(v)))
  })
  function allowed(req) {
    const host = req.headers.host
    return (
      [local + ':' + input, 'localhost:' + input].includes(host) &&
      (!req.headers.origin || req.headers.origin === 'http://' + host) &&
      (!req.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(req.headers['sec-fetch-site']))
    )
  }
  const ws = new WebSocketServer({ noServer: true, maxPayload: 65536 })
  server.on('upgrade', (req, socket, head) => {
    if (!allowed(req)) return socket.destroy()
    ws.handleUpgrade(req, socket, head, (peer) => {
      track(peer)
      peer.on('error', () => peer.terminate())
      peer.on('message', (bytes) =>
        incoming(bytes.toString().split(/\r?\n/), '', socket.remotePort, (result) => {
          if (peer.readyState === 1) peer.send(String(result))
        }),
      )
    })
  })
  server.on('error', fail)
  if (input) server.listen(input, local, ready)
  else ready()
  return {
    reply: ({ ticket, result }) => replies.get(ticket)?.(result),
    close() {
      for (const peer of clients) peer.terminate()
      for (const req of requests) req.destroy()
      for (const reply of replies.values()) reply('')
      server.closeAllConnections()
      server.close()
      ws.close()
    },
    write({ address, args, names }) {
      if (!target || requests.size >= 8 || !address.startsWith('/')) return
      const url = new URL('http://' + local + ':' + target + address)
      args.forEach((v, i) => url.searchParams.append(names?.[i] ?? String(i), v))
      const req = request(
        { host: local, port: target, path: url.pathname + url.search, timeout: 2000 },
        (res) => {
          let body = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            body += chunk
            if (body.length > 65536) res.destroy()
          })
          res.on('error', () => {})
          res.on('end', () => {
            if (res.statusCode !== 200) return
            for (const command of body.split(/\r?\n/))
              if (command.trim()) send({ port: target, address, command })
          })
        },
      )
      requests.add(req)
      req.on('close', () => requests.delete(req))
      req.on('error', () => send({ warning: 'Local HTTP endpoint unavailable' }))
      req.on('timeout', () => req.destroy())
    },
  }
}
