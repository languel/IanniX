#!/bin/zsh
# Build, sign, and notarize IanniX for macOS (Apple Silicon).
#
# Prerequisites:
#   brew install qtbase qtdeclarative qt5compat qtsvg
#   Xcode + Metal toolchain (xcodebuild -downloadComponent MetalToolchain)
#   frameworks/Syphon.framework (built from https://github.com/Syphon/Syphon-Framework)
#   A "Developer ID Application" certificate in the keychain
#   notarytool keychain profile (xcrun notarytool store-credentials <profile>)
#
# Signing configuration comes from the environment (or Tools/build-macos.local.env,
# which is gitignored — keep personal values there):
#   IANNIX_SIGN_IDENTITY   e.g. "Developer ID Application: Your Name (TEAMID)"
#   IANNIX_NOTARY_PROFILE  notarytool keychain profile name
#
# Usage: Tools/build-macos.sh
set -e

ROOT=$(cd "$(dirname "$0")/.." && pwd)
[ -f "$ROOT/Tools/build-macos.local.env" ] && source "$ROOT/Tools/build-macos.local.env"

QT="${IANNIX_QT_DIR:-/opt/homebrew/opt/qtbase}"
IDENTITY="${IANNIX_SIGN_IDENTITY:?set IANNIX_SIGN_IDENTITY (see header comment)}"
PROFILE="${IANNIX_NOTARY_PROFILE:?set IANNIX_NOTARY_PROFILE (see header comment)}"
VERSION=$(plutil -extract CFBundleShortVersionString raw "$ROOT/Info.plist")

cd "$ROOT"
mkdir -p build
# Never relink an already deployed bundle or carry over stale resources.
cd "$(mktemp -d "$ROOT/build/release.XXXXXXXX")"

echo "== Building IanniX $VERSION =="
"$QT/bin/qmake6" "$ROOT/IanniX.pro" CONFIG+=sdk_no_version_check QMAKE_APPLE_DEVICE_ARCHS=arm64
make -j"$(sysctl -n hw.ncpu)"

echo "== Bundling Qt frameworks =="
set -o pipefail
"$QT/bin/macdeployqt" IanniX.app 2>&1 | tee deploy.log
if grep -q '^ERROR:' deploy.log; then
    echo "Qt deployment failed" >&2
    exit 1
fi

if [[ -n "$(find IanniX.app -name '*.local.env' -print -quit)" ]]; then
    echo "Refusing to sign a bundle containing local settings" >&2
    exit 1
fi

echo "== Signing =="
find IanniX.app/Contents/Frameworks -name "*.dylib" -maxdepth 1 \
    -exec codesign --force --options runtime --timestamp -s "$IDENTITY" {} \;
for fw in IanniX.app/Contents/Frameworks/*.framework; do
    codesign --force --options runtime --timestamp -s "$IDENTITY" "$fw"
done
find IanniX.app/Contents/PlugIns -name "*.dylib" \
    -exec codesign --force --options runtime --timestamp -s "$IDENTITY" {} \;
codesign --force --options runtime --timestamp \
    --entitlements "$ROOT/entitlements.plist" -s "$IDENTITY" IanniX.app
codesign --verify --deep --strict IanniX.app

echo "== Notarizing app =="
ditto -c -k --keepParent IanniX.app IanniX-notarize.zip
xcrun notarytool submit IanniX-notarize.zip --keychain-profile "$PROFILE" --wait
xcrun stapler staple IanniX.app
rm IanniX-notarize.zip

echo "== Creating DMG =="
DMG="IanniX-$VERSION-macOS-arm64.dmg"
STAGE=$(mktemp -d)
cp -R IanniX.app "$STAGE/"
ln -s /Applications "$STAGE/Applications"
hdiutil create -volname "IanniX $VERSION" -srcfolder "$STAGE" -ov -format UDZO "$DMG"
rm -rf "$STAGE"

codesign --force --timestamp -s "$IDENTITY" "$DMG"
xcrun notarytool submit "$DMG" --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$DMG"
spctl -a -t open --context context:primary-signature -v "$DMG"

mv "$DMG" "$ROOT/build/$DMG"
echo "== Done: build/$DMG =="
