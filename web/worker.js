import { ready } from './typeface.js'
import library from '../Tools/JavaScript Library.js?raw'
import { createSession } from './script.js'
let session, resume
function configure(setup) {
  return new Promise((resolve) => {
    resume = resolve
    self.postMessage({ setup })
  })
}
self.onmessage = async ({ data }) => {
  try {
    if (data.answers) {
      resume(data.answers)
      resume = null
      return
    }
    if (data.incoming) {
      const commands = session.incoming(data.incoming)
      self.postMessage({ commands })
      return
    }
    await ready
    session = await createSession(
      library,
      data.source,
      data.values,
      data.seed,
      data.configure ? configure : undefined,
    )
    const { score, parameters, mixer } = session
    self.postMessage({ score, parameters, mixer })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
