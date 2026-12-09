#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="${NODE_BIN_DIR:-}:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if ! command -v node >/dev/null 2>&1 && [ -d "$HOME/.nvm/versions/node" ]; then
  LATEST_NVM="$(ls -d "$HOME/.nvm/versions/node"/*/bin 2>/dev/null | sort -V | tail -n 1 || true)"
  [ -n "$LATEST_NVM" ] && export PATH="$LATEST_NVM:$PATH"
fi
cd "$DIR"

if [ "$(uname -s)" = "Darwin" ]; then
  bash native/macos/build.sh
fi

npm run build
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dir
rm -rf "/Applications/阿良Beta-1.app"
ditto "release/mac-arm64/阿良Beta-1.app" "/Applications/阿良Beta-1.app"
xattr -cr "/Applications/阿良Beta-1.app" || true
codesign --force --deep --sign - "/Applications/阿良Beta-1.app"
echo "已更新 /Applications/阿良Beta-1.app，可直接从程序坞启动！"
