import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createSocket } from 'node:dgram'
import { connect } from 'node:net'
import { WebSocket } from 'ws'
import { attachBridge } from './bridge.js'
import { encodeTCP } from './ports.js'

const host = '127.0.0.1'
async function listen(t, server) {
  server.listen(0, host)
  await once(server, 'listening')
  t.after(() => server.close())
  return server.address().port
}
const read = async (client) => JSON.parse((await once(client, 'message'))[0])
async function bridge(t, protocol, config) {
  const http = createServer()
  attachBridge(http)
  const base = host + ':' + (await listen(t, http))
  const client = new WebSocket('ws://' + base + '/iannix/' + protocol, { origin: 'http://' + base })
  t.after(() => client.terminate())
  await once(client, 'open')
  const send = (value) => client.send(JSON.stringify(value))
  send(config)
  assert.deepEqual(await read(client), { ready: true })
  return { read: () => read(client), send }
}
async function free(t) {
  const server = createServer()
  const port = await listen(t, server)
  server.close()
  await once(server, 'close')
  return port
}
test('UDP bridge uses native command framing and accepts replies', { timeout: 3000 }, async (t) => {
  const receiver = createSocket('udp4')
  receiver.bind(0, host)
  await once(receiver, 'listening')
  t.after(() => receiver.close())
  const probe = createSocket('udp4')
  probe.bind(0, host)
  await once(probe, 'listening')
  const input = probe.address().port
  probe.close()
  const client = await bridge(t, 'udp', { in: input, out: receiver.address().port })
  client.send([{ args: ['note', 5, 60] }])
  assert.equal((await once(receiver, 'message'))[0].toString(), 'note 5 60;\n')
  receiver.send('goto 7.5;\n', input, host)
  assert.equal((await client.read()).command, 'goto 7.5')
})
for (const raw of [true, false])
  test(
    'TCP stream ' + (raw ? 'float32' : 'XML') + ' handles fragmented input',
    { timeout: 3000 },
    async (t) => {
      const port = await free(t)
      const client = await bridge(t, 'tcp', { in: port, raw })
      const peer = connect(port, host)
      t.after(() => peer.destroy())
      assert.deepEqual(await client.read(), { clients: 1 })
      const message = { address: 'sample', time: 1, args: raw ? [1.25, -2.5] : ['say "yes" & <hi>'] }
      client.send([message])
      const [data] = await once(peer, 'data')
      assert.deepEqual(data, Buffer.from(encodeTCP(message, raw)))
      if (raw) assert.equal(data.readFloatLE(4), -2.5)
      else assert.match(data.toString(), /NAME="\/sample".*yes&quot; &amp; &lt;hi&gt;/)
      peer.write(data.subarray(0, 2))
      peer.write(data.subarray(2))
      const response = await client.read()
      if (raw) assert.deepEqual(response.args, message.args)
      else assert.equal(response.command, message.args[0])
    },
  )
test('HTTP GET, WebSocket queries and named output parameters', { timeout: 4000 }, async (t) => {
  const port = await free(t)
  const server = createServer((req, res) => res.end('goto 2'))
  const target = await listen(t, server)
  const client = await bridge(t, 'http', { in: port, out: target })
  const response = fetch('http://' + host + ':' + port + '/?cmd=goto%201')
  const request = await client.read()
  assert.deepEqual(request.commands, ['goto 1'])
  client.send({ ticket: request.ticket, result: '1' })
  assert.equal(await (await response).text(), '1')
  const peer = new WebSocket('ws://' + host + ':' + port)
  t.after(() => peer.terminate())
  await once(peer, 'open')
  assert.deepEqual(await client.read(), { clients: 1 })
  peer.send('title')
  const ws = await client.read()
  assert.deepEqual(ws.commands, ['title'])
  client.send({ ticket: ws.ticket, result: 'New score' })
  assert.equal((await once(peer, 'message'))[0].toString(), 'New score')
  client.send([{ address: '/note', names: ['voice'], args: ['A & B'] }])
  assert.equal((await once(server, 'request'))[0].url, '/note?voice=A+%26+B')
  assert.equal((await client.read()).command, 'goto 2')
})
