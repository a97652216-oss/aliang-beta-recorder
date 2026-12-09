const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  buildCloverboardImportUrl,
  buildCloverboardLaunchArgs,
  extractFrameworkTimelineNodes,
  writeCloverboardInbox,
} = require('../dist-electron/platform/whiteboard-bridge');

test('preserves explicit framework logic words (【钩子】【痛点】【核心】【案例】【结尾】)', () => {
  const script = [
    '【钩子】3秒抛出录屏提词不穿帮的实测效果',
    '- 观众完全看不到白板',
    '【痛点】传统提词器只能死背逐字稿，一卡壳就重录',
    '【核心】用时间线框架词串联表达节奏',
    '【案例】演示阿良Beta-1 联动手写白板横向时间线',
    '【结尾】开源免费，评论区领取完整模板',
  ].join('\n');

  const nodes = extractFrameworkTimelineNodes(script);
  assert.deepEqual(
    nodes.map((n) => n.label),
    ['【钩子】', '【痛点】', '【核心】', '【案例】', '【结尾】'],
  );
  assert.deepEqual(nodes[0].points, ['3秒抛出录屏提词不穿帮的实测效果', '观众完全看不到白板']);
  assert.equal(nodes[2].tag, '核心');
  assert.equal(nodes[4].points[0], '开源免费，评论区领取完整模板');
});

test('maps plain paragraphs and chapters onto framework timeline nodes', () => {
  const nodesFromPlain = extractFrameworkTimelineNodes('第一段开场\n第二段核心演示\n第三段总结行动');
  assert.deepEqual(
    nodesFromPlain.map((n) => n.label),
    ['【钩子】', '【核心】', '【结尾】'],
  );

  const nodesFromChapters = extractFrameworkTimelineNodes('', [
    { title: '开场对比', startMs: 0 },
    { title: '【痛点】剪辑返工', startMs: 12000 },
    { title: '【核心】时间线联动', startMs: 35000 },
  ]);
  assert.deepEqual(
    nodesFromChapters.map((n) => n.label),
    ['【钩子】', '【痛点】', '【核心】'],
  );
  assert.equal(nodesFromChapters[1].startMs, 12000);
});

test('writes unified ~/.cloverboard/inbox.json with layout, stealth, and framework structure', () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'aliang-cloverboard-home-'));
  try {
    const res = writeCloverboardInbox({
      homeDir: tmpHome,
      title: '录屏时间线提词演示',
      outlineText: '【钩子】开场抓人\n【痛点】口播忘词\n【核心】时间线框架\n【案例】实录对比\n【结尾】一键三连',
      layout: 'vertical',
      mode: 'timeline',
      stealth: true,
      now: new Date('2026-12-05T14:50:00.000Z'),
    });

    const expectedInbox = path.join(tmpHome, '.cloverboard', 'inbox.json');
    assert.equal(res.inboxPath, expectedInbox);
    assert.ok(fs.existsSync(expectedInbox));
    assert.ok(fs.existsSync(res.outlinePath));

    const saved = JSON.parse(fs.readFileSync(expectedInbox, 'utf8'));
    assert.equal(saved.version, 1);
    assert.equal(saved.source, 'aliang-beta-1');
    assert.equal(saved.mode, 'timeline');
    assert.equal(saved.layout, 'vertical');
    assert.equal(saved.stealth, true);
    assert.equal(saved.title, '录屏时间线提词演示');
    assert.equal(saved.nodes.length, 5);
    assert.deepEqual(
      saved.nodes.map((n) => n.label),
      ['【钩子】', '【痛点】', '【核心】', '【案例】', '【结尾】'],
    );
    assert.match(saved.outline, /## 【钩子】/);
    assert.match(saved.outline, /## 【痛点】/);
    assert.match(saved.outline, /## 【核心】/);
    assert.match(saved.outline, /## 【案例】/);
    assert.match(saved.outline, /## 【结尾】/);
    assert.equal(saved.updatedAt, '2026-12-05T14:50:00.000Z');
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('builds silent open -g cloverboard://import?stealth=1&mode=timeline launch args', () => {
  const urlHorizontal = buildCloverboardImportUrl({ stealth: true, mode: 'timeline', layout: 'horizontal' });
  assert.equal(urlHorizontal, 'cloverboard://import?stealth=1&mode=timeline&layout=horizontal');
  assert.ok(urlHorizontal.startsWith('cloverboard://import?stealth=1&mode=timeline'));

  const launch = buildCloverboardLaunchArgs({ stealth: true, mode: 'timeline', layout: 'vertical' });
  assert.equal(launch.command, 'open');
  assert.deepEqual(launch.args, ['-g', 'cloverboard://import?stealth=1&mode=timeline&layout=vertical']);
});
