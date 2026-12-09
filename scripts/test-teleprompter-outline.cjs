const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const {
  computeCameraDockBounds,
  DEFAULT_TELEPROMPTER_WIDTH,
  DEFAULT_TELEPROMPTER_HEIGHT,
  CAMERA_TOP_MARGIN,
} = require(path.join(root, "dist-electron", "platform", "teleprompter-layout.js"));

test("computeCameraDockBounds centers window directly below MacBook camera notch", () => {
  const macbookWorkArea = { x: 0, y: 37, width: 1512, height: 945 };
  const bounds = computeCameraDockBounds(macbookWorkArea);
  assert.equal(bounds.width, DEFAULT_TELEPROMPTER_WIDTH);
  assert.equal(bounds.height, DEFAULT_TELEPROMPTER_HEIGHT);
  assert.equal(bounds.x, Math.round((1512 - DEFAULT_TELEPROMPTER_WIDTH) / 2));
  assert.equal(bounds.y, 37 + CAMERA_TOP_MARGIN);
});

test("computeCameraDockBounds clamps size on compact monitors and preserves secondary monitor offset", () => {
  const compactWorkArea = { x: 1920, y: 24, width: 500, height: 260 };
  const bounds = computeCameraDockBounds(compactWorkArea, 700, 320);
  assert.equal(bounds.width, 476);
  assert.equal(bounds.height, 236);
  assert.equal(bounds.x, 1920 + 12);
  assert.equal(bounds.y, 24 + CAMERA_TOP_MARGIN);
});

test("electron-builder.yml and release.yml cover macOS and Windows packaging targets", () => {
  const builderYml = fs.readFileSync(path.join(root, "electron-builder.yml"), "utf8");
  assert.match(builderYml, /icon:\s*assets\/icon\.icns/);
  assert.match(builderYml, /icon:\s*assets\/icon\.ico/);
  assert.match(builderYml, /\bdmg\b/);
  assert.match(builderYml, /\bzip\b/);
  assert.match(builderYml, /target:\s*nsis/);
  assert.match(builderYml, /target:\s*portable/);
  assert.ok(fs.existsSync(path.join(root, "assets", "icon.icns")), "assets/icon.icns must exist");
  assert.ok(fs.existsSync(path.join(root, "assets", "icon.ico")), "assets/icon.ico must exist");

  const releaseYml = fs.readFileSync(path.join(root, ".github", "workflows", "release.yml"), "utf8");
  assert.match(releaseYml, /runs-on:\s*macos-latest/);
  assert.match(releaseYml, /runs-on:\s*windows-latest/);
  assert.match(releaseYml, /electron-builder --mac/);
  assert.match(releaseYml, /electron-builder --win/);
  assert.match(releaseYml, /softprops\/action-gh-release/);
});
