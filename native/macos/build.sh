#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$DIR/bin"
swiftc -O -swift-version 5 \
  -framework AppKit \
  -framework AVFoundation \
  -framework CoreGraphics \
  -framework Foundation \
  -framework ScreenCaptureKit \
  -framework Vision \
  "$DIR/main.swift" \
  -o "$DIR/bin/aliang-mac-capture"
chmod +x "$DIR/bin/aliang-mac-capture"
echo "Built $DIR/bin/aliang-mac-capture"
