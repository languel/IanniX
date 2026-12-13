# IanniX web port

The web app lives alongside the native application. Its reference is the local macOS branch at de20215, including the three-voice MIDI example, channel mixer, speaker toggle and rewind on score change. This branch is experimental. See the [developer handoff](HANDOFF.md) for branch history and regression checks.

## Run locally

Use Node 22.22 or later. From the repository root run

```sh
cd web
npm ci
npm run dev -- --host 127.0.0.1
```

Open the printed URL in a desktop browser. Three.js selects WebGPU when available. Append `?webgl` to force WebGL 2. The active renderer appears beside the frame rate.

From `web/`, run `npm test` for the automated suite. For a production preview with the local bridge, run `npm run build` followed by `npm run preview -- --host 127.0.0.1`.

## Try a score

Open **Files → Examples → Fractals**, choose **Apply** in the parameter dialog and press Space. The blue trigger rings scale with the grid. Open **Glyphs** to see the transport reset and the readers follow the letter outlines. The examples are also useful starting points for editing. Save a local copy before experimenting.

## Workflows

- Reloading restores the last score paused, including unsaved edits and a separate unapplied Code draft. The browser keeps one recovery copy per origin, shared across tabs. Save named scores to keep multiple versions.
- Files opens original scores from the repository's Examples folder. Open a score or a folder, or drop files onto the window. Cmd+S saves to this browser and origin, including local image assets. Cmd+Shift+S saves a copy. Use / in a name for nested folders. Download exports a .iannix file with GUI commands and mixer settings. Keep referenced image files alongside it. Keep original scores backed up during testing.
- Space starts and pauses. Home rewinds. Edit the clock to seek. Use the speaker for local General MIDI and Config → Audio for the mixer. MIDI devices are opt-in.

### Workspace

- Drag the inspector divider to change its width without moving the grid or zooming the score. Double-click the divider to hide the inspector. Hover at the right edge and double-click to restore the same width.
- Open Timer and drag its digits to move it over the score or inspector. Click × to close it. Space still controls playback.
- Click the curve logo at the bottom right for About, project links and licenses. The SVG uses the 16 paths from Guillaume Jacquemin’s [IanniX logo score](../Examples/IanniX%20logo.iannix), © IanniX Association, adapted under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).

### IanniX Helper

Open **Helper** next to Code or click the question mark in the toolbar. Hover over drawing tools to see their gestures. **GUI messages** shows the last ten commands from score edits and transport controls, newest first. Repeated changes to the same point or property replace the preceding value. Opening another score clears the list.

Expand **Desktop · Score render** to read the original IanniX Helper. The topic follows the canvas and toolbar. Select **Guide** or another section to browse the desktop guide, commands, message variables, protocols and JavaScript functions. Search spans all sections. Desktop gestures and commands can differ from this port. The short hints, Commands and Shortcuts describe the web edition.

The offline [desktop reference](desktop-help.json) comes from the IanniX Association’s Qt status tips, inspector tooltips and command definitions. Run `python3 web/extract-helper.py` from the repository root to refresh it after changes to the native sources.

Choose Message, JavaScript, Max or Processing to change the recent messages and command examples. Click the copy icon on a row. The top copy button copies the history in execution order, except for Max where each row creates a separate patch. JavaScript produces `run(...)` calls for the Code tab. Max uses the input port in Config → OSC. Processing targets the [bundled sketch](../Patches/Processing). Enable OSC reception and incoming commands before using external controls. Commands containing `current` depend on the previously targeted object.

Switch from Code to Helper with the caret on a `run(...)` line to see its command syntax. Search **Commands** for syntax and descriptions or expand **Shortcuts** for keyboard and pointer controls.

### Draw and edit

Draw in the flat view. Option/Alt-double-click the canvas to recenter the top view at the current zoom. Cmd+0 also resets zoom. **Orange reader marks** indicate tools that attach a cursor. **Green tools** create standalone curves. To attach a reader later, select a curve and click the cursor with a plus sign.

| Action | Control |
| --- | --- |
| Draw straight segments | Click successive corners |
| Draw a smooth curve | Drag freehand or click successive points |
| Finish an open curve | Double-click, press Enter or Esc, click the active tool again, or use the checkmark |
| Close a loop | Click the first point |
| Correct a draft | Backspace removes the last point. The X discards the entire draft |
| Add a mathematical curve | Equation inserts a damped wave at the origin and opens its parameters in Info |
| Change selection | Shift-click to extend, Shift-drag to select a region, or choose a group in Objects |
| Edit geometry | Drag a point or use Info. Cmd+D duplicates the selection |
| Navigate | Drag the background to pan, right-drag to rotate, scroll to zoom, or press F to frame the selection or score |

The framed toolbar controls isolate playback and filter which object types the canvas and Cmd+A can select. These filters also appear in Objects. Snap X, Snap Y and object labels can be changed from the toolbar or Info. Files imports SVG paths as editable curves and images as textures.

### Info

Select an object on the canvas or in Objects. Selecting a curve opens 3D Space. Time and Messages become available for a single cursor or trigger. While Helper is open, switch to Info manually to inspect the selection.

| Section | Controls |
| --- | --- |
| General | ID, group, label, activity, colors and textures. Expand Score for counts, script parameters and diagnostics. |
| 3D Space | Position, dimensions, curve points, elasticity, cursor plane and View. Equation curves offer 13 templates, sample count and parameter sliders. |
| Time | Cursor speed or duration, multiplier, easing, pattern, offsets and duration lock. For triggers, set the active duration. |
| Messages | Output templates, interval in milliseconds, message text and cursor mapping for X, Y and Z. |
| Resources | Texture placement and the editable score palette. |

**Resample** replaces the curve with straight or smooth points at the requested count. Choose **Triggers** to place triggers along the curve and keep its geometry. Use Cmd+Z to undo.

**Resources** starts with 34 desktop colors and six texture slots. Click a file cell to assign a local image. X and Y are the center in score units. Width and Height set the extent. The syphon slot uses the browser video input. Restore default colors resets built-in names and leaves custom entries intact. Resource edits participate in undo and browser recovery.

### Score parameters

When you open or run a score that calls `ask()` in `askUserForParameters()`, a dialog groups its numeric and text fields by category. Apply builds the score with those answers. Cancel or Escape keeps the previous score. Edit the answers later under Info → General → Score. Reload recovery reuses the last answers without prompting.

### Edit scripts

Open **Code** from the sidebar or the top code button. Drag the sidebar divider or expand the editor to give the script more room. Option/Alt+Z toggles line wrapping in Code. The browser remembers this setting. Switching tabs keeps your draft. Use **Run** or Cmd+Enter to apply it, then save the score. Saving the score alone does not apply a script draft. **Revert script** discards unapplied edits.

### Connect devices and share output

- Config → OSC connects to a local, opt-in UDP bridge using the native aliases. Set the output port and optionally enable input before connecting. Only localhost endpoints are supported. A score cannot pick the destination host or enable the bridge.
- Config → Ports adds UDP text, TCP XML or little-endian float32, HTTP with WebSocket input on the same port, and Web Serial. Start the listener explicitly. Enable Run incoming commands only for trusted sources. Scripts with an incoming-message callback can still see packets when that checkbox is off. All network endpoints are on 127.0.0.1. Connecting hardware requires a browser with the relevant device API and user permission.
- Cmd+P toggles the performance window. Move it onto a projector and double-click the video for fullscreen. Space and Home also work from that window. Cmd+Shift+P or Config → Video → Snapshot saves a PNG at the requested scale. Snapshot dimensions are capped at 8192 pixels per side and 32 megapixels.
- Config → Video can open a clean output window or publish the canvas via WebRTC. Copy the local URL into another browser tab on this computer. Alternatively paste it under Video in and select Receive. Use `setTexture <id> syphon` on a trigger to use the incoming stream. Choose source requests a screen or window through the browser’s picker. Screen sharing is never automatic.
- Static hosting supports the score app. The network bridges and WebRTC signaling require the local Node server. No cloud service, remote STUN server or native app is required.

## Cursor motion

Smooth curves and explicit Bézier segments use the cubic derivative for cursor direction. Ellipses and equations interpolate directions from neighboring samples. Straight segments keep their sharp turns. The renderer samples playback at the display frame timestamp while the worker clock advances score events. This keeps cursor orientation independent of the previous frame when seeking or reversing playback.

## Score scale and type

At zoom 100 a newly opened score spans 13 units horizontally. Resizing the inspector preserves the pixel scale and left edge. Press F to fit the visible area again. Trigger rings have a radius of 0.18 units per Size and a 1.5 CSS pixel stroke. Cursor Width and Depth set the plane dimensions in score units. Cursor Size sets the outline weight in CSS pixels. Leave Fixed size at zero for the authored proportions. Raising it compensates for zoom on trigger radii and reader arrows.

Arial text in the bundled Glyphs example uses local Arimo outlines (SIL OFL, see public/Arimo-LICENSE.txt). Glyph shapes and cursor timing can differ slightly from native Arial. Other font families use a browser raster trace. When a non-curve takes a curve ID, the web editor assigns the displaced curve a spare ID to preserve existing cursor links.

## Implementation

- script.js runs each document in an isolated QuickJS VM in worker.js. Incoming messages retain the VM state. expressions.js evaluates a restricted set of mathematical expressions. engine.js and motion.js handle geometry, cursor timing and crossings.
- render.js uses a Three.js orthographic camera, batched curve segments and dynamic cursor geometry. messages.js maps score values to messages. bridge.js and signaling.js run only in Node.
- Audio uses SpessaSynth and GeneralUser GS by S. Christian Collins, loaded from local npm dependencies on demand. The bank's license and sample provenance notice are in node_modules/generaluser/LICENSE.txt. The sound differs from Apple General MIDI.
- Existing examples retain their individual licenses. See the headers and license files in ../Examples. The IanniX source is GPL licensed, see ../COPYING.txt.

## Verification and remaining differences

An earlier browser smoke test opened each of the 21 bundled examples at zero and started the transport in WebGPU. Selected scenes were also exercised in WebGL 2. The tests cover per-example object counts and cursor paths, smooth turns at simulated 60 fps, loop seams, reverse playback, drawing, selected geometry and message values, three-voice crossings, VM isolation, export and reload, and local network round trips. These checks do not establish identical geometry, event traces, timing or sound.

| Area | Working in this build | Remaining differences or unverified behavior |
| --- | --- | --- |
| Score editor | Flat drawing, point edits, group selection, five-section inspector, resampling, copy, duplicate, undo and redo | Advanced Bézier handle editing, exact desktop resampling behavior, arrangement commands and selection inside transformed groups |
| Playback | Independent worker ticks, seek, speed, patterns, easing, cursor planes, trigger gates and curve contacts | Browser scheduling can be throttled. Exact native collision, timing, easing and elasticity behavior needs comparison |
| Scripts | Isolated QuickJS score functions, parameters, messages, live editor and error locations | Partial command and expression coverage. No unrestricted filesystem, window or system pointer control. Unsupported targets and commands can appear in Info → General → Score |
| Storage | Local library, reload recovery, score download, SVG paths and local images | Browser storage is scoped to scheme, hostname and port. Export before clearing site data. No in-place filesystem writeback. Text outlines depend on browser fonts |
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
