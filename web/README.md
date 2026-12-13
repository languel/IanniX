# IanniX web port

The web app lives alongside the native application. Its reference is the local macOS branch at de20215, including the three-voice MIDI example, channel mixer, speaker toggle and rewind on score change. This branch is experimental.

Use Node 22.22 or later. From this directory run `npm ci`, then `npm run dev -- --host 127.0.0.1`. Open the printed URL in a desktop browser. Three.js selects WebGPU when available. Add `?webgl` to force WebGL 2. Run `npm test` for the score, transport and local protocol tests. Run `npm run build` and `npm run preview -- --host 127.0.0.1` for a production build with the local bridge.

## Workflows

- Files opens original scores from the repository's Examples folder. Open a score or a folder, or drop files onto the window. Cmd+S saves to this browser and origin, including local image assets. Cmd+Shift+S saves a copy. Use / in a name for nested folders. Download exports a .iannix file with GUI commands and mixer settings. Keep referenced image files alongside it. Keep original scores backed up during testing.
- Space starts and pauses. Home rewinds. Edit the clock to seek. Use the speaker for local General MIDI and Config → Audio for the mixer. MIDI devices are opt-in.
- Draw on the flat score. Shift adds to a selection. Drag points, duplicate with Cmd+D or use Objects to select a group. Import SVG as editable curves and images as textures. Edit score parameters, colors, textures and object properties in Infos. Open Code from the sidebar or toolbar and run the script with Cmd+Enter. Choose the orange-marked tools to attach a cursor or the green tools to create a standalone curve. Click corners for straight segments. Click or drag for smooth curves. Double-click, press Enter or Esc, click the active tool again, or use the checkmark to finish. Click the first point to close a loop. Backspace removes the last point. The X discards the draft. Equation inserts the native damped wave at the origin and opens its parameters. The dashed selection buttons control playback isolation and which object types the canvas and Cmd+A can select. Snap X and Snap Y work independently. Select a curve and use the cursor plus button to add another cursor. Drag the background to pan, right drag to rotate, scroll to zoom, press F to frame the selection or whole score and use Cmd+0 to reset.
- Config → OSC connects to a local, opt-in UDP bridge using the native aliases. Set the output port and optionally enable input before connecting. Only localhost endpoints are supported. A score cannot pick the destination host or enable the bridge.
- Config → Ports adds UDP text, TCP XML or little-endian float32, HTTP with WebSocket input on the same port, and Web Serial. Start the listener explicitly. Enable Run incoming commands only for trusted sources. Scripts with an incoming-message callback can still see packets when that checkbox is off. All network endpoints are on 127.0.0.1. Connecting hardware requires a browser with the relevant device API and user permission.
- Cmd+P toggles the performance window. Move it onto a projector and double-click the video for fullscreen. Space and Home also work from that window. Cmd+Shift+P or Config → Video → Snapshot saves a PNG at the requested scale. Snapshot dimensions are capped at 8192 pixels per side and 32 megapixels.
- Config → Video can open a clean output window or publish the canvas via WebRTC. Copy the local URL into another browser tab on this computer. Alternatively paste it under Video in and select Receive. Use `setTexture <id> syphon` on a trigger to use the incoming stream. Choose source requests a screen or window through the browser’s picker. Screen sharing is never automatic.
- Static hosting supports the score app. The network bridges and WebRTC signaling require the local Node server. No cloud service, remote STUN server or native app is required.

## Score scale and type

The horizontal span is 13 score units at zoom 100. Trigger rings have a radius of 0.18 units per Size and a 1.5 CSS pixel stroke. Cursor Width and Depth set the plane dimensions in score units. Cursor Size sets the outline weight in CSS pixels. Leave Fixed size at zero for the authored proportions. Raising it compensates for zoom on trigger radii and reader arrows.

Arial text in the bundled Glyphs example uses local Arimo outlines (SIL OFL, see public/Arimo-LICENSE.txt). Glyph shapes and cursor timing can differ slightly from native Arial. Other font families use a browser raster trace. When a non-curve takes a curve ID, the web editor assigns the displaced curve a spare ID to preserve existing cursor links.

## Implementation

- script.js runs each document in an isolated QuickJS VM in worker.js. Incoming messages retain the VM state. expressions.js evaluates a restricted set of mathematical expressions. engine.js and motion.js handle geometry, cursor timing and crossings.
- render.js uses a Three.js orthographic camera, batched curve segments and dynamic cursor geometry. messages.js maps score values to messages. bridge.js and signaling.js run only in Node.
- Audio uses SpessaSynth and GeneralUser GS by S. Christian Collins, loaded from local npm dependencies on demand. The bank's license and sample provenance notice are in node_modules/generaluser/LICENSE.txt. The sound differs from Apple General MIDI.
- Existing examples retain their individual licenses. See the headers and license files in ../Examples. The IanniX source is GPL licensed, see ../COPYING.txt.

## Verification and remaining differences

The browser smoke test opened each of the 21 bundled examples at zero and started the transport in WebGPU. Selected scenes were also exercised in WebGL 2. The tests cover loading, selected geometry and message values, three-voice crossings, VM isolation, export and reload, and local network round trips. These checks do not establish identical geometry, event traces, timing or sound.

| Area | Working in this build | Remaining differences or unverified behavior |
| --- | --- | --- |
| Score editor | Flat drawing, point edits, group selection, property inspector, copy, duplicate, undo and redo | Advanced Bézier handle editing, native resampling, arrangement commands and selection inside transformed groups |
| Playback | Independent worker ticks, seek, speed, patterns, easing, cursor planes, trigger gates and curve contacts | Browser scheduling can be throttled. Exact native collision, timing, easing and elasticity behavior needs comparison |
| Scripts | Isolated QuickJS score functions, parameters, messages, live editor and error locations | Partial command and expression coverage. No unrestricted filesystem, window or system pointer control. Unsupported targets and commands can appear in Infos → Score |
| Storage | Local library, score download, SVG paths and local images | Browser storage is scoped to scheme, hostname and port. Export before clearing site data. No in-place filesystem writeback. Text outlines depend on browser fonts |
| Audio and devices | Local GM audio, SoundFont picker, MIDI and serial selection | Physical MIDI and serial devices untested. No native tablet, Kinect, Art-Net or virtual MIDI driver integration |
| Communication | Local OSC, UDP, TCP, HTTP and WebSocket. Direct object commands can update a saved score | No LAN discovery or remote hosts. HTTP supports text queries, with a subset of property getters. No HTTP image server. Script callback changes are transient |
| Video | Local WebRTC output and live input on triggers, separate performance window, PNG export | Replaces Syphon with a browser stream. No system-wide Syphon endpoint. Screen capture picker, physical second display and long-running performance sessions still need testing |

## Repeating the local interface check

In a blank score, open Config → Ports → HTTP / WebSocket. Set Output port to 0 and Input port to 51974. Enable Receive HTTP and Run incoming commands, then connect. From the same computer run the following.

```sh
curl -G http://127.0.0.1:51974/ \
  --data-urlencode 'cmd=add curve 1' \
  --data-urlencode 'cmd=setPointAt current 1 3 0' \
  --data-urlencode 'cmd=setPos 1 -1.5 0' \
  --data-urlencode 'cmd=add cursor 2' \
  --data-urlencode 'cmd=setCurve 2 1' \
  --data-urlencode 'cmd=goto 1.5'
```

Disconnect. Objects should show curve 1 and cursor 2, with the cursor halfway along the line. Save a browser copy and reload it. Both objects should remain and the transport should return to zero.
