const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { CrossPlatformCaptureManager } = require('../dist-electron/platform/capture-manager');

test('fragmented native JSON, acknowledged pause, stop deduplication, and discard', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aliang-manager-test-'));
  const bin = path.join(root, 'native/macos/bin/aliang-mac-capture');
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  fs.writeFileSync(bin, `#!${process.execPath}
const fs=require('fs'),path=require('path'),rl=require('readline');
const out=process.argv[process.argv.indexOf('--out-dir')+1];
const emit=x=>process.stdout.write(JSON.stringify(x)+'\\n');
for(const f of ['screen.mp4','sys.m4a','mic.m4a','events.json']) fs.writeFileSync(path.join(out,f),'fixture');
process.stdout.write('{"ok":true,"status":"rec');
setTimeout(()=>process.stdout.write('ording"}\\n'),20);
rl.createInterface({input:process.stdin}).on('line',line=>{
  if(line==='PAUSE')emit({ok:true,status:'paused',elapsedMs:100});
  if(line==='RESUME')emit({ok:true,status:'recording',elapsedMs:100});
  if(line==='STOP')setTimeout(()=>{emit({ok:true,status:'stopped',sysAudioPath:path.join(out,'sys.m4a')});process.exit()},300);
});
`, { mode: 0o755 });
  const m = new CrossPlatformCaptureManager(root);
  try {
    assert.equal((await m.start({ sourceKind: 'window', sourceId: '1' })).ok, true);
    assert.equal((await m.togglePause()).ok, true);
    assert.equal(m.status().paused, true);
    assert.equal((await m.togglePause()).ok, true);
    assert.equal(m.status().paused, false);
    const p = m.stop();
    assert.equal(m.stop(), p);
    assert.equal(m.status().stopping, true);
    const result = await p;
    assert.equal(result.ok, true);
    assert.ok(fs.existsSync(result.sysAudioPath));
    m.release(true);
    assert.equal(fs.existsSync(result.outDir), false);
    assert.equal(m.status().stopping, false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('passes whiteboard stealth exclusion flags to native capture helper', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aliang-manager-exclude-'));
  const bin = path.join(root, 'native/macos/bin/aliang-mac-capture');
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  fs.writeFileSync(bin, `#!${process.execPath}
const rl=require('readline');
const emit=x=>process.stdout.write(JSON.stringify(x)+'\\n');
emit({ok:true,status:'recording',argv:process.argv.slice(2)});
rl.createInterface({input:process.stdin}).on('line',line=>{
  if(line==='STOP'){emit({ok:true,status:'stopped'});process.exit();}
});
`, { mode: 0o755 });
  const m = new CrossPlatformCaptureManager(root);
  try {
    const startRes = await m.start({
      sourceKind: 'display',
      sourceId: '1',
      excludeWhiteboard: true,
      excludeAppNames: ['手写白板'],
      excludeBundleIds: ['org.example.whiteboard'],
    });
    assert.equal(startRes.ok, true);
    const argv = startRes.argv || [];
    assert.equal(argv[argv.indexOf('--exclude-app-names') + 1], '手写白板');
    assert.equal(argv[argv.indexOf('--exclude-bundle-ids') + 1], 'org.example.whiteboard');
    await m.stop();
    m.release(true);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
