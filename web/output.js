import { subscribe } from './stream.js'
const status = document.querySelector('span'),
  video = document.querySelector('video')
function fail(e) {
  video.srcObject = null
  status.textContent = e.message ?? e
}
try {
  const stop = subscribe(
    location.hash.slice(1),
    (stream) => {
      video.srcObject = stream
      video.onplaying = () => (status.textContent = '')
      video.play().catch(fail)
    },
    fail,
  )
  window.addEventListener('pagehide', stop)
} catch (e) {
  fail(e)
}
