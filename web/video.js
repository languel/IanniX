import { publish, subscribe } from './stream.js'
import { $, button } from './ui.js'
import { Projector } from 'lucide'
export function videoSharing(canvas, render, report) {
  const source = document.querySelector('#source')
  const share = document.querySelector('#share')
  const input = document.querySelector('#input')
  let output, stream
  const performanceButton = button($('windows'), 'Performance mode', () => share.click(), Projector)
  function reflect(on) {
    performanceButton.classList.toggle('on', on)
    performanceButton.setAttribute('aria-pressed', on)
    share.textContent = on ? 'Close output' : 'Open output'
  }
  reflect(false)
  function stop() {
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    const popup = output
    output = null
    popup?.close()
    reflect(false)
  }
  share.onclick = () => {
    if (output) return stop()
    try {
      output = window.open('', '_blank', 'popup,width=960,height=600')
      if (!output) throw Error('Allow popups to open video output')
      const doc = output.document
      doc.title = 'IanniX — Video out'
      doc.body.style = 'margin:0;background:black'
      const video = doc.createElement('video')
      video.style = 'display:block;width:100vw;height:100vh;object-fit:contain'
      video.muted = true
      video.autoplay = true
      video.playsInline = true
      video.srcObject = stream = canvas.captureStream(60)
      doc.body.append(video)
      reflect(true)
      const fullscreen = () =>
        doc.fullscreenElement ? doc.exitFullscreen() : doc.documentElement.requestFullscreen()
      video.ondblclick = fullscreen
      video.title = 'Double-click for fullscreen'
      output.onkeydown = (e) => {
        if (e.key === 'f') fullscreen()
        if (e.key === ' ') {
          e.preventDefault()
          $('transport').children[1].click()
        }
        if (e.key === 'Home') $('transport').children[0].click()
        if (e.key === 'Escape' && !doc.fullscreenElement) stop()
      }
      output.addEventListener('pagehide', stop, { once: true })
    } catch (e) {
      stop()
      report(e)
    }
  }
  let stopSending, stopReceiving
  $('publish').onclick = () => {
    if (stopSending) {
      stopSending()
      return
    }
    try {
      stopSending = publish(
        canvas.captureStream(60),
        (url, n) => {
          $('publish').textContent = url ? 'Stop sharing' : 'Share via WebRTC'
          $('viewers').textContent = url ? n + ' connected' : ''
          $('link').hidden = !url
          $('url').value = url
          $('watch').href = url
          if (!url) stopSending = null
        },
        report,
      )
    } catch (e) {
      report(e)
    }
  }
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('url').value)
      $('url').select()
    } catch {
      $('url').select()
    }
  }
  $('join').onclick = () => {
    try {
      const link = new URL($('incoming').value)
      if (link.origin !== location.origin) throw Error('Use a video link from this local IanniX server')
      stopReceiving = subscribe(link.hash.slice(1), connect, (e) => {
        disconnect()
        report(e)
      })
      $('receive').hidden = true
      input.textContent = 'Disconnect'
    } catch (e) {
      report(e)
    }
  }
  function disconnect() {
    stopReceiving?.()
    stopReceiving = null
    $('receive').hidden = false
    source.srcObject?.getTracks().forEach((t) => t.stop())
    source.srcObject = null
    source.hidden = true
    render.setInput(null)
    input.textContent = 'Choose source'
  }
  input.onclick = async () => {
    if (source.srcObject || stopReceiving) return disconnect()
    try {
      const capture = await navigator.mediaDevices.getDisplayMedia({ audio: false, video: true })
      await connect(capture)
    } catch (e) {
      disconnect()
      report(e)
    }
  }
  async function connect(capture) {
    try {
      $('receive').hidden = true
      source.srcObject = capture
      capture.getVideoTracks()[0].onended = disconnect
      await source.play()
      source.hidden = false
      render.setInput(source)
      input.textContent = 'Disconnect'
    } catch (e) {
      disconnect()
      report(e)
    }
  }
  window.addEventListener('pagehide', () => {
    stopSending?.()
    stop()
    disconnect()
  })
}
