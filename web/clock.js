// Keep one outstanding tick at most. A slow frame must not queue a burst of old ticks.
let timer,
  outstanding = false
self.onmessage = ({ data }) => {
  if (data === 'ack') {
    outstanding = false
    return
  }
  clearInterval(timer)
  outstanding = false
  if (data)
    timer = setInterval(() => {
      if (outstanding) return
      outstanding = true
      self.postMessage(null)
    }, 5)
}
