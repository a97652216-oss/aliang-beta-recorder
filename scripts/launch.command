#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="${NODE_BIN_DIR:-}:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if ! command -v node >/dev/null 2>&1 && [ -d "$HOME/.nvm/versions/node" ]; then
  LATEST_NVM="$(ls -d "$HOME/.nvm/versions/node"/*/bin 2>/dev/null | sort -V | tail -n 1 || true)"
  [ -n "$LATEST_NVM" ] && export PATH="$LATEST_NVM:$PATH"
fi
cd "$DIR"

if [ "$(uname -s)" = "Darwin" ] && [ ! -x "native/macos/bin/aliang-mac-capture" ]; then
  bash native/macos/build.sh
fi

if [ ! -f "dist/index.html" ] || [ ! -f "dist-electron/main.js" ]; then
  npm run build
fi

NODE_ENV=production ./node_modules/.bin/electron .
