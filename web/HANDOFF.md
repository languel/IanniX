# Web port handoff · 13 December 2026

## Branch and runtime

Work on `codex/threejs-port` in [languel/IanniX](https://github.com/languel/IanniX/tree/codex/threejs-port). The native reference is `de20215`. The separate macOS release `v0.9.22-arm64` points to `f8ab917`. The browser work follows the workspace and recovery checkpoint `590d19a`. Compare against that checkpoint with `git diff 590d19a..HEAD -- web`.

Use Node 22.22 or later. From the repository root run

```sh
cd web
npm ci
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Open [the local editor](http://127.0.0.1:5174/) or [force WebGL 2](http://127.0.0.1:5174/?webgl). The browser library and one recovery copy live in IndexedDB for this exact origin. Multiple tabs can overwrite that copy. Use an isolated browser profile for smoke tests. Keep the repository layout intact because Vite reads examples, the JavaScript library and the native template file outside `web/`.

## Where to work

| Area | Entry points and behavior |
| --- | --- |
| Parameters | `script.js` runs configuration in QuickJS. `worker.js` and `document.js` pause creation while `ui.js` collects typed answers. The load deadline pauses too. `main.js` keeps the current score on cancellation and skips prompting during recovery. `library.js` reads marked parameter assignments from downloads as editable defaults. |
| Code and Helper | `editor.js` uses a CodeMirror compartment for persistent Option/Alt+Z wrapping. `helper.js` renders context and recent commands. `command-help.js` shares signatures with autocomplete and formats examples. `desktop-help.js` browses 48 guide topics and 218 reference entries. Desktop documentation includes features beyond the web runtime. |
| Inspector | `inspector.js` builds the five Info sections and reads presets from `Tools/Templates/_IanniX.txt`. `resources.js` defines the native palette and texture rectangles. `editing.js` resamples from the prepared curve distance table. `script.js` parses edits and `render.js` applies score colors, texture slots and viewport mapping. |
| Persistence | `library.js` reserves numeric key 0 for recovery. Named scores use string keys. `main.js` checkpoints edits and keeps unapplied Code drafts separate. Downloaded scores reference image files, so keep the files together. |

After changing native help sources, run `python3 web/extract-helper.py` from the repository root and review the generated `web/desktop-help.json` diff. The extractor reads the Qt UI files, inspector tooltips, command macros and help definitions.

## Verification

Run `npm test` and `npm run build` in `web/`. This checkpoint passed 75 tests. Vite reports a large main chunk. For interactive checks, follow the [web guide](README.md) and use these cases.

1. Open Torus, set Quantity to 6, wait longer than seven seconds and apply. Objects should list six curves and six cursors. Cancel opening Fractals and verify Torus stays open. Reload and check that playback is paused without another prompt.
2. Open Helper, draw a curve and choose JavaScript. Verify the preview and clipboard contain `run(...)` calls. Search the desktop reference for `setpointat`. Toggle wrap in Code, reload and check that the setting persists.
3. Add Equation with cursor. Try the templates and resample to 17 points. Verify all XYZ values remain visible at a narrow inspector width. Select the cursor to test duration lock, message interval and mapping.
4. Assign an image to the background slot, resize it, reload and verify the image remains. Remove a built-in color and restore defaults. Drag the divider and confirm that the grid and pointer targets stay aligned.

## Remaining checks

- Compare resampling, elasticity, cursor timing and transformed-group selection against desktop IanniX. The desktop reference is broader than the implemented command set.
- Verify copied patches in Max and Processing, live video inputs and physical MIDI/serial hardware. Format tests and browser checks do not establish device interoperability.
- Fractals sends `setColor cursors` but assigns cursors to the group `values`. The unresolved-target diagnostic reflects the bundled example. Preserve the original example when investigating.
