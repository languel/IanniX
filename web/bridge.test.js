import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createSocket } from 'node:dgram'
import { WebSocket } from 'ws'
import { fromBuffer, toBuffer } from 'osc-min'
import { attachBridge } from './bridge.js'
test('local bridge transmits and receives OSC over UDP', { timeout: 3000 }, async (t) => {
  const host = '127.0.0.1'
  const receiver = createSocket('udp4')
  receiver.bind(0, host)
  await once(receiver, 'listening')
  t.after(() => receiver.close())
  const probe = createSocket('udp4')
  probe.bind(0, host)
  await once(probe, 'listening')
  const input = probe.address().port
  probe.close()
  const http = createServer()
  attachBridge(http)
  http.listen(0, host)
  await once(http, 'listening')
  t.after(() => http.close())
  const base = host + ':' + http.address().port
  const url = 'ws://' + base + '/iannix/osc'
  const denied = new WebSocket(url, { origin: 'http://example.invalid' })
  await once(denied, 'error')
  const client = new WebSocket(url, { origin: 'http://' + base })
  t.after(() => client.terminate())
  await once(client, 'open')
  client.send(JSON.stringify({ out: receiver.address().port, in: input }))
  assert.deepEqual(JSON.parse((await once(client, 'message'))[0]), { ready: true })
  client.send(JSON.stringify([{ address: '/trigger', args: [10, 'abc', 0.5] }]))
  const packet = fromBuffer((await once(receiver, 'message'))[0])
  assert.equal(packet.address, '/trigger')
  assert.deepEqual(
    packet.args.map((a) => a.value),
    [10, 'abc', 0.5],
  )
  receiver.send(toBuffer({ address: '/iannix/play', args: [1] }), input, host)
  assert.deepEqual(JSON.parse((await once(client, 'message'))[0]), {
    address: '/iannix/play',
    args: [1],
    port: receiver.address().port,
  })
})
