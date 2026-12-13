# IanniX web port

The web app lives alongside the native application. Its reference is the local macOS branch at de20215, including the three-voice MIDI example, channel mixer, speaker toggle and rewind on score change. This branch is experimental.

Use Node 22.22 or later. From this directory run `npm ci`, then `npm run dev -- --host 127.0.0.1`. Open the printed URL in a desktop browser. Three.js selects WebGPU when available. Add `?webgl` to force WebGL 2. Run `npm test` for the score, transport and OSC tests. Run `npm run build` and `npm run preview -- --host 127.0.0.1` for a production build with the local bridge.

## Workflows

- Files opens original scores from the repository's Examples folder. Open a score or a folder, or drop files onto the window. Cmd+S saves to this browser and origin, including local image assets. Cmd+Shift+S saves a copy. Use / in a name for nested folders. Download exports a .iannix file with GUI commands and mixer settings. Keep referenced image files alongside it. Keep original scores backed up during testing.
- Space starts and pauses. Home rewinds. Edit the clock to seek. Use the speaker for local General MIDI and Config → Audio for the mixer. MIDI devices are opt-in.
- Draw on the flat score. Shift adds to a selection. Drag points, duplicate with Cmd+D or use Objects to select a group. Import SVG as editable curves and images as textures. Edit score parameters, colors, textures and object properties in Infos. The script editor runs with Cmd+Enter. The pulse toggle includes a cursor with each new curve. Select a curve and use the flag to add another cursor. Drag the background to pan, right drag to rotate, scroll to zoom and use Cmd+0 to reset.
- Config → OSC connects to a local, opt-in UDP bridge using the native aliases. Set the output port and optionally enable input before connecting. Only localhost endpoints are supported. A score cannot pick the destination host or enable the bridge.
- Config → Video can open a clean output window or publish the canvas via WebRTC. Copy the local URL into another browser tab on this computer. Alternatively paste it under Video in and select Receive. Use `setTexture <id> syphon` on a trigger to use the incoming stream. Choose source requests a screen or window through the browser’s picker. Screen sharing is never automatic.
- Static hosting supports the score app. The OSC bridge and WebRTC signaling require the local Node server. No cloud service, remote STUN server or native app is required.

## Implementation

- script.js runs each document in an isolated QuickJS VM in worker.js. Incoming messages retain the VM state. expressions.js evaluates a restricted set of mathematical expressions. engine.js and motion.js handle geometry, cursor timing and crossings.
- render.js uses a Three.js orthographic camera, batched curve segments and dynamic cursor geometry. messages.js maps score values to messages. bridge.js and signaling.js run only in Node.
- Audio uses SpessaSynth and GeneralUser GS by S. Christian Collins, loaded from local npm dependencies on demand. The bank's license and sample provenance notice are in node_modules/generaluser/LICENSE.txt. The sound differs from Apple General MIDI.
- Existing examples retain their individual licenses. See the headers and license files in ../Examples. The IanniX source is GPL licensed, see ../COPYING.txt.

## Parity checks still needed

Script execution tests cover all bundled examples. They do not establish identical geometry, event traces, timing or sound. Compare native and web playback with deterministic examples first. Outstanding areas include advanced curve editing, exact collision behavior, uncommon script commands and expressions, resource management, hardware interfaces and native protocol integrations. The web port has its own neutral controls with the familiar toolbar, four inspector tabs and bottom transport.
