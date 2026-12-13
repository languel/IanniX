IanniX for Apple Silicon
=======================

This repository is the Apple Silicon fork of [IanniX](https://github.com/buzzinglight/IanniX) (the original project points Apple Silicon users here). Signed and notarized native macOS builds are available on the [releases page](https://github.com/languel/IanniX/releases).

IanniX is a graphical open-source sequencer for digital art inspired by the work of Iannis Xenakis. It sends Open Sound Control (OSC) events and curves to your real-time environment.

> [!WARNING]
> **Use IanniX on an isolated performance network with trusted devices.** Network control is enabled by default. Other devices on the network can send commands without a password. Keep IanniX off public or shared Wi-Fi and never expose its ports to the internet. Disable unused interfaces in **CONFIG → NETWORK**.
>
> Open only scores you trust. Scores can run JavaScript, read local files and send messages. IanniX is designed for live performance in a controlled setting.

Getting started
===============
1. On an Apple Silicon Mac running macOS 14.4 or later, [download the latest signed DMG](https://github.com/languel/IanniX/releases/latest).
2. Open the DMG and drag **IanniX** into **Applications**.
3. Open **FILES → Examples → Fractals**, accept the default parameters and press Play.
4. Use the moon or sun in the toolbar to switch themes. Press `Cmd+,` to configure OSC, MIDI or Syphon.

## What’s new in 0.9.22

- **Dark mode is the default** on first launch. Upgrades keep your saved theme and interface settings.
- **Updates** now point to this fork’s GitHub releases. IanniX only offers newer stable Apple Silicon builds. Opening a score directly skips the check, and playback suppresses update prompts.
- **Qt 6** is bundled with the app. Thanks to [Davide Gagliardi](https://github.com/ddgg-el) for the [Qt 6 port](https://github.com/languel/IanniX/pull/1). The About window credits Liubo Borissov for the Apple Silicon port.
- **Syphon Out** supports antialiasing. Quitting with active message output no longer crashes, and **Save and refresh score** prompts once for script parameters.
- **Network control** passes incoming arguments to scripts as text. Turning off **Enable Web** also stops WebSocket control.

> ⚠️ **Platform support:** this fork is developed and tested **only on Apple Silicon Macs** (arm64, recent macOS). The changes are not intentionally platform-specific, but Windows, Linux, and Intel Macs are untested here and may have regressed — use [upstream](https://github.com/buzzinglight/IanniX) for those platforms.

The final Qt 5 build is [0.9.20 for Apple Silicon](https://github.com/languel/IanniX/releases/tag/v0.9.20-arm64). Its source is tagged `last-qt5`.

## Branches
- `main` — stable; releases are built from here
- `dev-macos-arm64` — ongoing work (Apple Silicon focus)
- `pr/*` — single-topic branches based on upstream `master`, intended for upstream pull requests

## Changes in this fork

### Build / platform
- Updated for Apple Silicon (arm64): builds with Homebrew Qt 6.9 or later on current macOS
- Syphon.framework built from source for arm64 and vendored in `frameworks/`
- Syphon client ported to the modern `SyphonOpenGLClient` API (enabling Syphon-In crashed with the legacy API)
- Hardened-runtime codesigning + notarization script: `Tools/build-macos.sh`
- Restored `icons/IanniX.qrc` (accidentally removed by an over-broad `.gitignore`)

### Content & files
- Bundled Examples and Patches are copied into `~/Documents/IanniX` at launch (missing files only — edits are preserved; delete a file to restore the original). Saving into the signed app bundle would break its code signature
- File browser shows one coherent tree (your Documents/IanniX folder); right-click any file or folder to reveal it in Finder
- The accent color is configurable: INFOS → RESOURCES → COLORS → `gui_accent`

### UI / theming
- The theme switch updates the canvas, toolbar, inspector, transport, helper and script editor together.
- Theme engine in `misc/uitheme.cpp`: one parameterized stylesheet + per-theme palette applied app-wide (Fusion base style). Do not add color-bearing stylesheets to `.ui` files — widget-level stylesheets block app-stylesheet updates on theme switches
- Configurable interface accent color (`gui_accent` in INFOS → RESOURCES → COLORS, default muted steel blue); a RESTORE DEFAULT COLORS button resets the palette
- Script editor: dark/light syntax color schemes, theme-following help pane, line-number gutter no longer collides with the scrollbar
- Transport: playback rate as a compact number box next to the clock
- Keyboard shortcuts: `Cmd+0` resets the view to 2D (object editing is disabled while the camera is rotated); `Cmd+Shift+C` adds a cursor; `Cmd+,` opens Preferences (Config tab), revealing the Inspector if it was closed

### Stability
- Fixed a crash (use-after-free) when opening scores after the file browser refreshed itself
- The file browser recovers automatically if the first launch races the macOS Documents-folder permission prompt

### Using Syphon
- **Out** (CONFIG → SOFTWARE → Enable Syphon Out): publishes the score render as a Syphon server for any client (MadMapper, OBS, VDMX…)
- **In** (Enable Syphon In): registers the first available Syphon source as a live texture named `syphon`. Show it on a trigger with `run("settexture <id> syphon");` from the script editor (or the equivalent message over OSC)

## License
This project is licensed under the GNU General Public License (GPL), as per the original repository.

Documentation
============
https://github.com/buzzinglight/IanniX/wiki

Build IanniX
============

macOS (Apple Silicon)
---------------------
- `brew install qtbase qtdeclarative qt5compat qtsvg`
- Xcode with the Metal toolchain (`xcodebuild -downloadComponent MetalToolchain`) — only needed to rebuild Syphon
- Syphon.framework is vendored in `frameworks/` (built from https://github.com/Syphon/Syphon-Framework for arm64+x86_64)
- Build + sign + notarize + DMG: `Tools/build-macos.sh` (requires a Developer ID certificate and a notarytool keychain profile)
- For release builds, use the official Qt 6.12.1 macOS SDK with Qt 5 Core Compatibility and set `IANNIX_QT_DIR` to its `macos` directory. Homebrew libraries may require a newer macOS than the SDK.
- Or manually:

        mkdir qt6-build && cd qt6-build
        /opt/homebrew/opt/qtbase/bin/qmake6 ../IanniX.pro CONFIG+=sdk_no_version_check
        make -j8
        /opt/homebrew/opt/qtbase/bin/macdeployqt IanniX.app
        codesign --force --deep -s - IanniX.app   # ad-hoc; required on Apple Silicon

  Use a fresh build directory when switching Qt versions or rebuilding after deployment. Relinking a deployed app can mix Qt libraries. If Homebrew reports a conflict with a linked Qt 5, run `brew unlink qt@5` before installing Qt 6. This keeps Qt 5 installed.

- If you want to build IanniX with Kinect support, you'll need libfreenect (http://openkinect.org/wiki/Getting_Started)

Other platforms
---------------
Install Qt 6.9 or later with Qt Declarative (QML), OpenGL Widgets and Qt 5 Core Compatibility. Open IanniX.pro in Qt Creator. These targets are untested in this fork.
