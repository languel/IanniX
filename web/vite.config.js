import { attachSignaling } from './signaling.js'
import { attachBridge } from './bridge.js'
import { resolve } from 'node:path'
export default {
  base: './',
  build: { rolldownOptions: { input: ['index.html', 'output.html'] } },
  plugins: [
    {
      name: 'iannix-osc',
      configureServer(s) {
        if (s.httpServer) {
          attachBridge(s.httpServer)
          attachSignaling(s.httpServer)
        }
      },
      configurePreviewServer(s) {
        if (s.httpServer) {
          attachBridge(s.httpServer)
          attachSignaling(s.httpServer)
        }
      },
    },
  ],
  server: {
    fs: {
      allow: [
        '.',
        '../Examples',
        '../icons',
        resolve('../Tools/JavaScript Library.js'),
        resolve('../Tools/Templates/_IanniX.txt'),
      ],
    },
  },
  optimizeDeps: {
    include: ['spessasynth_lib'],
    exclude: ['quickjs-emscripten', 'quickjs-emscripten-core', '@jitl/quickjs-wasmfile-release-sync'],
  },
}
