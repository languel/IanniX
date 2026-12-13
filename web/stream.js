function signal(key, role) {
  return new WebSocket('ws://' + location.host + '/iannix/video/' + key + '/' + role)
}
function peer(socket, id) {
  const pc = new RTCPeerConnection({ iceServers: [] })
  const send = (data) => {
    if (socket.readyState === 1) socket.send(JSON.stringify({ ...data, id }))
  }
  pc.onicecandidate = (e) => {
    if (e.candidate) send({ ice: e.candidate })
  }
  const pending = []
  return {
    pc,
    async offer(stream) {
      for (const track of stream.getVideoTracks()) pc.addTrack(track, stream)
      await pc.setLocalDescription(await pc.createOffer())
      send({ offer: pc.localDescription })
    },
    async receive({ offer, answer, ice }) {
      if (ice) {
        if (!pc.remoteDescription) pending.push(ice)
        else await pc.addIceCandidate(ice)
        return
      }
      await pc.setRemoteDescription(offer ?? answer)
      for (const candidate of pending.splice(0)) await pc.addIceCandidate(candidate)
      if (offer) {
        await pc.setLocalDescription(await pc.createAnswer())
        send({ answer: pc.localDescription })
      }
    },
  }
}
export function publish(stream, update, fail) {
  const key = crypto.randomUUID(),
    socket = signal(key, 'publish')
  const viewers = new Map()
  const url = new URL('output.html', location.href)
  url.hash = key
  const refresh = () => update(url.href, viewers.size)
  socket.onopen = refresh
  socket.onmessage = async (e) => {
    const packet = JSON.parse(e.data),
      id = packet.id
    try {
      if (packet.join) {
        const target = peer(socket, id)
        viewers.set(id, target)
        refresh()
        await target.offer(stream)
      } else if (packet.leave) {
        viewers.get(id)?.pc.close()
        viewers.delete(id)
        refresh()
      } else await viewers.get(id)?.receive(packet)
    } catch (err) {
      fail(err)
    }
  }
  socket.onclose = () => {
    for (const target of viewers.values()) target.pc.close()
    for (const t of stream.getTracks()) t.stop()
    update('', 0)
  }
  socket.onerror = () => fail('Video sharing requires the local server')
  return () => socket.close()
}
export function subscribe(key, connect, fail) {
  if (!/^[a-f0-9-]{36}$/.test(key)) throw Error('Invalid video link')
  const socket = signal(key, 'watch'),
    target = peer(socket)
  target.pc.ontrack = (e) => connect(e.streams[0])
  socket.onmessage = (e) => target.receive(JSON.parse(e.data)).catch(fail)
  let stopped = false
  socket.onclose = () => {
    target.pc.close()
    if (!stopped) fail('Video source disconnected')
  }
  return () => {
    stopped = true
    socket.close()
  }
}
