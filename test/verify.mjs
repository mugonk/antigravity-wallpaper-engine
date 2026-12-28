#!/usr/bin/env node
/**
 * End-to-end verification suite for Antigravity Wallpaper Engine.
 * Runs fully isolated against a temp data dir and a synthetic ASAR archive.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Isolate data dir BEFORE importing server modules
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-we-test-'));
const dataDir = path.join(tmpRoot, 'data');
const mockConvRoot = path.join(tmpRoot, 'mock-agy');
const mockConvDir = path.join(mockConvRoot, 'conversations');
fs.mkdirSync(mockConvDir, { recursive: true });
process.env.AGY_WE_DATA_DIR = dataDir;
process.env.AGY_WE_KEEP_STEAM_ENV = '1';
process.env.DSH_WE_STEAM_ROOT = path.join(tmpRoot, 'empty-steam');
process.env.AGY_WE_CONVERSATION_DIRS = mockConvDir;
process.env.AGY_WE_DISABLE_AUTO_UPDATE = '1';

const { startServer } = await import('../server/index.mjs');
const {
  checkAsarStatus,
  patchAsar,
  removeWeHookFromAsar,
  readAsar,
  ZH_CN_MARKER,
} = await import('../scripts/patch-asar.mjs');

let passed = 0;
async function runTest(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    throw err;
  }
}

function createFakeAsar(outPath, mainJsContent, appVersion = '2.36.0') {
  const mainBuf = Buffer.from(mainJsContent, 'utf8');
  const pkgBuf = Buffer.from(JSON.stringify({ name: 'antigravity', version: appVersion }), 'utf8');
  const header = {
    files: {
      'package.json': {
        size: pkgBuf.length,
        offset: '0',
      },
      dist: {
        files: {
          'main.js': {
            size: mainBuf.length,
            offset: String(pkgBuf.length),
          },
        },
      },
    },
  };
  const headerStr = Buffer.from(JSON.stringify(header), 'utf8');
  const padded = (headerStr.length + 3) & ~3;
  const payloadSize = 4 + padded;
  const pickleSize = 4 + payloadSize;
  const prefix = Buffer.alloc(16 + padded, 0);
  prefix.writeUInt32LE(4, 0);
  prefix.writeUInt32LE(pickleSize, 4);
  prefix.writeUInt32LE(payloadSize, 8);
  prefix.writeUInt32LE(headerStr.length, 12);
  headerStr.copy(prefix, 16);
  fs.writeFileSync(outPath, Buffer.concat([prefix, pkgBuf, mainBuf]));
}

let srv = null;

try {
  console.log('[verify] starting Antigravity Wallpaper Engine verification suite...');

  await runTest('1. Renderer bundle exists and parses cleanly', async () => {
    const bundlePath = path.join(ROOT, 'runtime', 'renderer.bundle.js');
    assert.ok(fs.existsSync(bundlePath), 'renderer.bundle.js must exist (run npm run build first)');
    const src = fs.readFileSync(bundlePath, 'utf8');
    assert.ok(src.length > 5000, 'bundle looks unexpectedly small');
    new vm.Script(src, { filename: 'renderer.bundle.js' });
  });

  srv = await startServer({ port: 0, host: '127.0.0.1', writePortFile: true });
  const base = srv.apiBase;

  await runTest('2. Health & settings endpoints sanitize and persist', async () => {
    const hRes = await fetch(`${base}/wallpaper-engine/health`);
    assert.equal(hRes.status, 200);
    const h = await hRes.json();
    assert.equal(h.ok, true);
    assert.equal(h.webwallglAvailable, true);

    const pRes = await fetch(`${base}/wallpaper-engine/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blur: 999, accent: 'not-a-color', fxEnabled: true, sceneLiveFps: 60 }),
    });
    assert.equal(pRes.status, 200);
    const saved = await pRes.json();
    assert.equal(saved.settings.blur, 48, 'blur should clamp to 48');
    assert.equal(saved.settings.accent, '#75e6f5', 'invalid color should keep fallback');
    assert.equal(saved.settings.fxEnabled, true);
    assert.equal(saved.settings.sceneLiveFps, 60);
  });

  await runTest('3. Presets list, save, and delete lifecycle', async () => {
    const list1 = await (await fetch(`${base}/wallpaper-engine/presets`)).json();
    assert.ok(Array.isArray(list1.presets) && list1.presets.length >= 2, 'should include builtin presets');

    const created = await (await fetch(`${base}/wallpaper-engine/presets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '测试预设', values: { blur: 24, accent: '#ff5500' } }),
    })).json();
    assert.equal(created.ok, true);
    const pid = created.preset.id;

    const delRes = await fetch(`${base}/wallpaper-engine/presets/${encodeURIComponent(pid)}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
  });

  await runTest('4. Upload PNG, Range media serving, local-only URL rejection, and delete', async () => {
    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const upRes = await fetch(`${base}/wallpaper-engine/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent('demo-test.png'),
        'X-Wallpaper-Title': encodeURIComponent('测试壁纸'),
      },
      body: pngBytes,
    });
    assert.equal(upRes.status, 200);
    const up = await upRes.json();
    assert.equal(up.ok, true);

    const inv = await (await fetch(`${base}/wallpaper-engine/inventory`)).json();
    const found = inv.wallpapers.find((w) => w.id === up.entry.id);
    assert.ok(found, 'uploaded local wallpaper should appear in inventory');
    assert.equal(found.localVerified, true, 'inventory items must be verified local files');

    const rangeRes = await fetch(`${base}${found.mediaUrl}`, { headers: { Range: 'bytes=0-7' } });
    assert.equal(rangeRes.status, 206);
    const slice = Buffer.from(await rangeRes.arrayBuffer());
    assert.equal(slice.length, 8);
    assert.deepEqual(slice, pngBytes.subarray(0, 8));

    // Remote URL import must be rejected under local-only policy
    const urlRes = await fetch(`${base}/wallpaper-engine/url-import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com/bg.jpg', title: '外链测试' }),
    });
    assert.equal(urlRes.status, 403, 'remote URL wallpaper import must be rejected');

    const del1 = await fetch(`${base}/wallpaper-engine/upload/${encodeURIComponent(up.entry.id)}`, { method: 'DELETE' });
    assert.equal(del1.status, 200);
  });

  await runTest('5. Custom WE web project scan, /scene-files fence, shim injection & /props', async () => {
    const customRoot = path.join(tmpRoot, 'custom-wallpapers');
    const wpDir = path.join(customRoot, 'mock-web-wp');
    fs.mkdirSync(wpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'secret.txt'), 'TOP_SECRET');
    fs.writeFileSync(path.join(wpDir, 'project.json'), JSON.stringify({
      title: '模拟网页壁纸',
      type: 'web',
      file: 'index.html',
      general: {
        properties: {
          speed: { type: 'slider', text: '速度', value: 5, min: 1, max: 10 },
          glow: { type: 'bool', text: '发光', value: true },
        },
      },
    }));
    fs.writeFileSync(path.join(wpDir, 'index.html'), '<!doctype html><html><head></head><body><h1>Mock</h1></body></html>');

    await fetch(`${base}/wallpaper-engine/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customWallpaperDirs: [customRoot] }),
    });
    const inv = await (await fetch(`${base}/wallpaper-engine/rescan`, { method: 'POST' })).json();
    const webWp = inv.wallpapers.find((w) => w.title === '模拟网页壁纸');
    assert.ok(webWp, 'custom web wallpaper should be discovered');

    // HTML entry should receive shim + seed props injection
    const htmlRes = await fetch(`${base}${webWp.webEntryUrl}`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('__weSeedProps'), 'web wallpaper HTML should receive seeded properties');

    // Path traversal must be blocked with 403
    const escRes = await fetch(`${base}/wallpaper-engine/scene-files/${webWp.token}/..%2F..%2Fsecret.txt`);
    assert.equal(escRes.status, 403, 'path traversal out of wallpaper root must be fenced (403)');

    // Props GET & POST
    const props1 = await (await fetch(`${base}/wallpaper-engine/props/${webWp.token}`)).json();
    assert.equal(props1.ok, true);
    assert.ok(props1.props.some((p) => p.name === 'speed' && p.value === 5));

    const props2 = await (await fetch(`${base}/wallpaper-engine/props/${webWp.token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ overrides: { speed: 9, unknownKey: 123 } }),
    })).json();
    assert.equal(props2.ok, true);
    assert.equal(props2.overrides.speed, 9);
    assert.equal('unknownKey' in props2.overrides, false);
  });

  await runTest('6. WebWallGL live renderer assets & diag beacon', async () => {
    const idx = await fetch(`${base}/wallpaper-engine/scene-live/index.html`);
    assert.equal(idx.status, 200);
    const eng = await fetch(`${base}/wallpaper-engine/scene-live/engine/webwallgl.global.min.js`);
    assert.equal(eng.status, 200);
    const engText = await eng.text();
    assert.ok(engText.length > 50000, 'webwallgl global bundle should be served');

    const dRes = await fetch(`${base}/diag?msg=verify-ping&lvl=info`);
    assert.equal(dRes.status, 200);
    const logs = await (await fetch(`${base}/wallpaper-engine/diag-log`)).json();
    assert.ok(logs.lines.some((l) => String(l.detail).includes('verify-ping')));
  });

  await runTest('7. ASAR patch & surgical removal preserves antigravity-zh-cn hook', async () => {
    const fakeAsar = path.join(tmpRoot, 'fake-app.asar');
    const zhLine = `${ZH_CN_MARKER} try{require('fake-zh');}catch{}\n`;
    createFakeAsar(fakeAsar, `${zhLine}console.log("main");\n`);

    const st0 = checkAsarStatus(fakeAsar);
    assert.equal(st0.wePatched, false);
    assert.equal(st0.zhCnPatched, true);
    assert.equal(st0.appVersion, '2.36.0');

    const p1 = patchAsar(fakeAsar);
    assert.equal(p1.ok, true);
    assert.equal(p1.alreadyPatched, false);
    assert.equal(p1.zhCnPreserved, true);

    const st1 = checkAsarStatus(fakeAsar);
    assert.equal(st1.wePatched, true);
    assert.equal(st1.zhCnPatched, true);
    assert.equal(st1.appVersion, '2.36.0');

    // Check integrity hash metadata was written
    const parsed = readAsar(fakeAsar);
    const mainEntry = parsed.header.files.dist.files['main.js'];
    assert.equal(mainEntry.integrity?.algorithm, 'SHA256');
    assert.ok(mainEntry.integrity?.hash?.length === 64);

    // Idempotent second patch
    const p2 = patchAsar(fakeAsar);
    assert.equal(p2.ok, true);
    assert.equal(p2.alreadyPatched, true);

    // Surgical removal must remove WE hook while keeping ZH-CN hook intact
    const r1 = removeWeHookFromAsar(fakeAsar);
    assert.equal(r1.ok, true);
    assert.equal(r1.removed, true);
    assert.equal(r1.zhCnPreserved, true);

    const st2 = checkAsarStatus(fakeAsar);
    assert.equal(st2.wePatched, false);
    assert.equal(st2.zhCnPatched, true, 'antigravity-zh-cn hook MUST remain intact after removing WE hook');
  });

  await runTest('8. Mascot artwork serving, custom mascot upload & reset-all', async () => {
    const mRes = await fetch(`${base}/wallpaper-engine/mascot/gemini`);
    assert.equal(mRes.status, 200);
    assert.equal(mRes.headers.get('content-type'), 'image/png');
    const mBytes = Buffer.from(await mRes.arrayBuffer());
    assert.ok(mBytes.length > 1000, 'builtin mascot png should be served');

    const tinyPng = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const upM = await (await fetch(`${base}/wallpaper-engine/mascot/custom`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: tinyPng,
    })).json();
    assert.equal(upM.ok, true);
    assert.equal(upM.settings.mascotForm, 'custom');
    assert.equal(upM.settings.ropeStyle, 'mascot');

    const getM = await fetch(`${base}/wallpaper-engine/mascot/custom`);
    assert.equal(getM.status, 200);

    const rst = await (await fetch(`${base}/wallpaper-engine/reset-all`, { method: 'POST' })).json();
    assert.equal(rst.ok, true);
    assert.equal(rst.settings.blur, 9);

    const delM = await fetch(`${base}/wallpaper-engine/mascot/custom`, { method: 'DELETE' });
    assert.equal(delM.status, 200);
  });

  await runTest('9. Telemetry SQLite parser & monitor dashboard endpoints', async () => {
    const { DatabaseSync } = await import('node:sqlite');

    const encVarint = (n) => {
      let v = BigInt(n);
      const out = [];
      while (v >= 0x80n) {
        out.push(Number((v & 0x7fn) | 0x80n));
        v >>= 7n;
      }
      out.push(Number(v));
      return Buffer.from(out);
    };
    const pbVar = (fn, val) => Buffer.concat([encVarint((fn << 3) | 0), encVarint(val)]);
    const pbBytes = (fn, buf) => Buffer.concat([encVarint((fn << 3) | 2), encVarint(buf.length), buf]);
    const pbStr = (fn, str) => pbBytes(fn, Buffer.from(str, 'utf8'));

    const nowSec = Math.floor(Date.now() / 1000);
    // Build conversation_summaries.db
    const sumDb = new DatabaseSync(path.join(mockConvRoot, 'conversation_summaries.db'));
    sumDb.exec('CREATE TABLE conversation_summaries (conversation_id TEXT, title TEXT, preview TEXT, step_count INTEGER, workspace_uris TEXT)');
    sumDb.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?)').run(
      'conv-demo-001',
      '液态玻璃监控台测试会话',
      '预览文本',
      4,
      JSON.stringify(['file:///d:/chajian/antigravity-wallpaper-engine'])
    );
    sumDb.close();

    // Build conversations/conv-demo-001.db
    const cDb = new DatabaseSync(path.join(mockConvDir, 'conv-demo-001.db'));
    cDb.exec('CREATE TABLE gen_metadata (idx INTEGER, data BLOB)');
    cDb.exec('CREATE TABLE steps (idx INTEGER, step_type INTEGER, status INTEGER, metadata BLOB, step_payload BLOB)');

    const usagePb = Buffer.concat([
      pbVar(2, 12000),  // uncachedIn
      pbVar(5, 48000),  // cachedIn
      pbVar(3, 3500),   // totalOut
      pbVar(9, 1500),   // thinkTokens
      pbVar(10, 2000),  // replyTokens
    ]);
    const durTtft = pbVar(1, 2);
    const durStream = pbVar(1, 10);
    const maxCtxPb = pbBytes(9, pbBytes(10, pbVar(4, 200000)));
    const innerGen = Buffer.concat([
      pbBytes(4, usagePb),
      pbBytes(11, durTtft),
      pbBytes(12, durStream),
      maxCtxPb,
      pbStr(21, 'Gemini 4 Neon (High)'),
    ]);
    const topGen = Buffer.concat([pbBytes(1, innerGen), pbVar(2, 1)]);
    cDb.prepare('INSERT INTO gen_metadata VALUES (?, ?)').run(0, topGen);

    const tsStart = pbBytes(1, pbVar(1, nowSec - 15));
    const tsEnd = pbBytes(8, pbVar(1, nowSec - 10));
    const toolCall1 = pbBytes(20, Buffer.concat([
      pbStr(2, 'run_command'),
      pbStr(3, JSON.stringify({ CommandLine: 'git status --short' })),
    ]));
    const toolCall2 = pbBytes(20, Buffer.concat([
      pbStr(2, 'read_file'),
      pbStr(3, JSON.stringify({ Path: 'C:/Users/demo/skills/antigravity-wallpaper-engine/SKILL.md' })),
    ]));
    cDb.prepare('INSERT INTO steps VALUES (?, ?, ?, ?, ?)').run(0, 14, 3, Buffer.concat([tsStart, tsEnd]), null);
    cDb.prepare('INSERT INTO steps VALUES (?, ?, ?, ?, ?)').run(1, 132, 3, Buffer.concat([tsStart, tsEnd, toolCall1]), null);
    cDb.prepare('INSERT INTO steps VALUES (?, ?, ?, ?, ?)').run(2, 132, 3, Buffer.concat([tsStart, tsEnd, toolCall2]), null);
    cDb.close();

    const dashRes = await fetch(`${base}/wallpaper-engine/telemetry/dashboard?refresh=1`);
    assert.equal(dashRes.status, 200);
    const dash = await dashRes.json();
    assert.equal(dash.ok, true);
    assert.equal(dash.sqliteAvailable, true);
    assert.equal(dash.scannedConversations, 1);
    assert.equal(dash.totals.all.tokens, 12000 + 48000 + 3500);
    assert.equal(dash.totals.all.cached, 48000);
    assert.equal(dash.totals.all.uncached, 12000);
    assert.equal(dash.totals.all.output, 3500);
    assert.equal(dash.totals.all.turns, 1);
    assert.equal(dash.totals.all.toolCalls, 2);
    assert.ok(dash.totals.all.costUsd > 0, 'costUsd should be calculated');
    assert.ok(dash.totals.all.savedUsd > 0, 'savedUsd should reflect cached tokens');
    assert.equal(dash.totals.all.topCommands[0].name, 'git');
    assert.equal(dash.totals.all.topSkills[0].name, 'antigravity-wallpaper-engine');
    assert.equal(dash.hourlyToday.length, 24);
    assert.equal(dash.daily14.length, 14);
    assert.equal(dash.heatmap.length, 140);
    assert.ok(dash.achievement && dash.achievement.code && dash.achievement.tier >= 1);
    assert.equal(dash.conversations.length, 1);
    assert.equal(dash.conversations[0].title, '液态玻璃监控台测试会话');
    assert.equal(dash.conversations[0].workspace, 'antigravity-wallpaper-engine');
    assert.equal(dash.conversations[0].model, 'Gemini 4 Neon');

    const convRes = await fetch(`${base}/wallpaper-engine/telemetry/conversation?id=conv-demo-001&allowLatest=0`);
    assert.equal(convRes.status, 200);
    const convJson = await convRes.json();
    assert.equal(convJson.ok, true);
    assert.equal(convJson.metrics.found, true);
    assert.equal(convJson.metrics.conversationId, 'conv-demo-001');
    assert.equal(convJson.metrics.contextPct, 31);
    assert.equal(convJson.metrics.userTurns, 1);
    assert.equal(convJson.metrics.totalSteps, 3);
    assert.equal(convJson.metrics.toolCalls, 2);
    assert.equal(convJson.metrics.modelSec, 12);
    assert.equal(convJson.metrics.toolSec, 10);
    assert.equal(convJson.metrics.avgTtftSec, 2);
    assert.equal(convJson.metrics.avgTps, 350);
    assert.equal(convJson.metrics.sessionTotalTokens, 12000 + 48000 + 3500);
    assert.equal(convJson.metrics.sessionUncachedIn, 12000);
    assert.equal(convJson.metrics.sessionCachedIn, 48000);
    assert.equal(convJson.metrics.sessionTotalOut, 3500);
    assert.equal(convJson.metrics.sessionCacheHitPct, 80);
    const bd = convJson.metrics.contextBreakdown;
    assert.ok(bd && bd.systemPrompt > 0 && bd.toolDefs > 0 && bd.messages > 0, 'contextBreakdown should split system/tools/messages');
    assert.equal(bd.systemPrompt + bd.toolDefs + bd.messages, convJson.metrics.usedContext, 'contextBreakdown must sum to usedContext');

    // Missing conversation with allowLatest=0 must not leak another session
    const missRes = await fetch(`${base}/wallpaper-engine/telemetry/conversation?id=non-existent-id&allowLatest=0`);
    assert.equal(missRes.status, 200);
    const missJson = await missRes.json();
    assert.equal(missJson.ok, true);
    assert.equal(missJson.metrics.found, false);
    assert.equal(missJson.metrics.sessionTotalTokens, 0);

    // Monitor & composer stats settings toggle persistence
    const mSet = await (await fetch(`${base}/wallpaper-engine/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monitorEnabled: false, monitorNavBadge: false, composerStatsEnabled: false, autoCheckUpdate: false }),
    })).json();
    assert.equal(mSet.settings.monitorEnabled, false);
    assert.equal(mSet.settings.monitorNavBadge, false);
    assert.equal(mSet.settings.composerStatsEnabled, false);
    assert.equal(mSet.settings.autoCheckUpdate, false);
  });

  await runTest('10. Built-in GitHub Release hot-updater (semver, SHA-256, atomic apply & preserve)', async () => {
    const { execFileSync } = await import('node:child_process');
    const { createHash } = await import('node:crypto');
    const {
      compareSemver,
      pickReleaseZipAsset,
      applyUpdateFromZip,
      readInstalledVersion,
    } = await import('../server/updater.mjs');

    assert.equal(compareSemver('1.1.0', '1.0.2'), 1);
    assert.equal(compareSemver('1.1.0', 'v1.1.0'), 0);
    assert.equal(compareSemver('1.0.9', '1.1.0'), -1);

    const picked = pickReleaseZipAsset({
      tag_name: 'v1.1.0',
      assets: [
        { name: 'notes.txt', browser_download_url: 'https://example.com/notes.txt', size: 10 },
        {
          name: 'antigravity-wallpaper-engine-v1.1.0-win-portable.zip',
          browser_download_url: 'https://example.com/portable.zip',
          size: 5120,
          digest: `sha256:${'a'.repeat(64)}`,
        },
      ],
    });
    assert.equal(picked.name, 'antigravity-wallpaper-engine-v1.1.0-win-portable.zip');
    assert.equal(picked.sha256, 'a'.repeat(64));

    // Verify HTTP /update/status endpoint reports current installed version from plugin.json
    const expectedVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugin.json'), 'utf8')).version;
    const stRes = await fetch(`${base}/wallpaper-engine/update/status`);
    assert.equal(stRes.status, 200);
    const stJson = await stRes.json();
    assert.equal(stJson.ok, true);
    assert.equal(stJson.update.currentVersion, expectedVersion);

    // Create synthetic installed plugin dir & v1.2.0 zip archive
    const fakePluginDir = path.join(tmpRoot, 'fake-plugin');
    fs.mkdirSync(path.join(fakePluginDir, 'server'), { recursive: true });
    fs.mkdirSync(path.join(fakePluginDir, 'runtime'), { recursive: true });
    fs.mkdirSync(path.join(fakePluginDir, 'node_modules', 'demo'), { recursive: true });
    fs.writeFileSync(path.join(fakePluginDir, 'plugin.json'), JSON.stringify({ name: 'antigravity-wallpaper-engine', version: '1.0.2' }));
    fs.writeFileSync(path.join(fakePluginDir, 'server', 'index.mjs'), '// v1.0.2');
    fs.writeFileSync(path.join(fakePluginDir, 'runtime', 'renderer.bundle.js'), '// v1.0.2');
    fs.writeFileSync(path.join(fakePluginDir, 'runtime', '.heartbeat.json'), JSON.stringify({ alive: true }));
    fs.writeFileSync(path.join(fakePluginDir, 'node_modules', 'demo', 'keep.txt'), 'PRESERVED');

    const pkgSrc = path.join(tmpRoot, 'release-src', 'antigravity-wallpaper-engine-v1.2.0');
    fs.mkdirSync(path.join(pkgSrc, 'server'), { recursive: true });
    fs.mkdirSync(path.join(pkgSrc, 'runtime'), { recursive: true });
    fs.writeFileSync(path.join(pkgSrc, 'plugin.json'), JSON.stringify({ name: 'antigravity-wallpaper-engine', version: '1.2.0' }));
    fs.writeFileSync(path.join(pkgSrc, 'server', 'index.mjs'), '// v1.2.0 updated');
    fs.writeFileSync(path.join(pkgSrc, 'runtime', 'renderer.bundle.js'), '// v1.2.0 bundle');

    const zipOut = path.join(tmpRoot, 'update-v1.2.0.zip');
    execFileSync('powershell', [
      '-NoProfile', '-NonInteractive', '-Command',
      `Compress-Archive -Path '${pkgSrc}' -DestinationPath '${zipOut}' -Force`,
    ], { windowsHide: true });

    const realSha = createHash('sha256').update(fs.readFileSync(zipOut)).digest('hex');

    // Wrong SHA-256 must reject without modifying target dir
    await assert.rejects(
      () => applyUpdateFromZip({ zipPath: zipOut, pluginDir: fakePluginDir, expectedSha256: '0'.repeat(64) }),
      /SHA-256/
    );
    assert.equal(readInstalledVersion(fakePluginDir), '1.0.2');

    // Valid SHA-256 applies cleanly while preserving .heartbeat.json and existing node_modules
    const applied = await applyUpdateFromZip({ zipPath: zipOut, pluginDir: fakePluginDir, expectedSha256: realSha });
    assert.equal(applied.ok, true);
    assert.equal(applied.version, '1.2.0');
    assert.equal(readInstalledVersion(fakePluginDir), '1.2.0');
    assert.equal(fs.readFileSync(path.join(fakePluginDir, 'server', 'index.mjs'), 'utf8'), '// v1.2.0 updated');
    assert.equal(fs.existsSync(path.join(fakePluginDir, '.update-in-progress')), false, 'lock file must be removed');
    assert.equal(JSON.parse(fs.readFileSync(path.join(fakePluginDir, 'runtime', '.heartbeat.json'), 'utf8')).alive, true);
    assert.equal(fs.readFileSync(path.join(fakePluginDir, 'node_modules', 'demo', 'keep.txt'), 'utf8'), 'PRESERVED');
  });

  await runTest('11. Startup no-freeze guard (no MutationObserver classList loop when inactive)', async () => {
    const glassSrc = fs.readFileSync(path.join(ROOT, 'runtime', 'renderer', 'glass-engine.js'), 'utf8');
    const wpSrc = fs.readFileSync(path.join(ROOT, 'runtime', 'renderer', 'wallpaper-layer.js'), 'utf8');
    assert.ok(
      !glassSrc.includes("document.documentElement.classList.remove('agy-we-overlay-open')"),
      'glass-engine must guard classList.remove on <html> to avoid Blink MutationObserver microtask loops'
    );
    assert.ok(
      !wpSrc.includes("document.documentElement.classList.toggle('agy-we-active'"),
      'wallpaper-layer must guard <html> class mutations instead of calling classList.toggle unconditionally'
    );

    const { spawn, spawnSync } = await import('node:child_process');
    const { pathToFileURL } = await import('node:url');
    const chromeCandidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ];
    const chromeExe = chromeCandidates.find((p) => fs.existsSync(p));
    if (chromeExe) {
      const reproHtml = path.join(tmpRoot, 'repro-inactive-boot.html');
      const bundleUrl = pathToFileURL(path.join(ROOT, 'runtime', 'renderer.bundle.js')).href;
      fs.writeFileSync(reproHtml, `<!doctype html>
<html class="dark"><head><meta charset="utf-8"></head><body>
<div id="root">boot</div>
<script>
window.electronNative = {};
window.__AGY_WE_CONFIG__ = { apiBase: 'http://127.0.0.1:1', version: '1.2.4', buildStamp: 'verify-11' };
window.fetch = async (url) => {
  const u = String(url);
  let data = { ok: true };
  if (u.includes('/settings')) data = { ok: true, settings: { enabled: true, wallpaperId: '' } };
  else if (u.includes('/inventory')) data = { ok: true, wallpapers: [], playlists: [], total: 0 };
  else if (u.includes('/presets')) data = { ok: true, presets: [] };
  else if (u.includes('/update/status')) data = { ok: true, update: { status: 'idle', hasUpdate: false } };
  else if (u.includes('/system-fonts')) data = { ok: true, families: [], builtin: [], builtinMono: [] };
  else if (u.includes('/telemetry/conversation')) data = { ok: true, metrics: { found: false } };
  else if (u.includes('/telemetry/dashboard')) data = { ok: true, scannedConversations: 0, totals: { all: {} } };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => data, text: async () => JSON.stringify(data) };
};
setTimeout(() => { document.getElementById('root').textContent = 'BOOT_RESPONSIVE_OK'; }, 180);
</script>
<script src="${bundleUrl}"></script>
</body></html>`, 'utf8');
      const profDir = path.join(tmpRoot, 'chrome-prof');
      const res = spawnSync(chromeExe, [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        `--user-data-dir=${profDir}`,
        '--virtual-time-budget=800',
        '--dump-dom',
        pathToFileURL(reproHtml).href,
      ], { encoding: 'utf8', timeout: 8000 });
      assert.equal(res.status, 0, `headless Chromium must exit cleanly without hanging (err=${res.error?.code || res.status})`);
      assert.ok((res.stdout || '').includes('BOOT_RESPONSIVE_OK'), 'renderer event loop must stay responsive when wallpaperId is empty');
    }
  });

  await runTest('12. Compact divider cleanup, transparent top edge & zero-delay Settings overlay', async () => {
    const { listPresets } = await import('../server/presets.mjs');
    const agyBuiltins = listPresets().filter((p) => p.builtin && !p.upstream);
    assert.ok(agyBuiltins.length >= 4, 'must include built-in Antigravity presets');
    for (const p of agyBuiltins) {
      assert.equal(p.values.headerGlass, false, `preset ${p.id} must default headerGlass=false`);
    }

    const { spawn, spawnSync } = await import('node:child_process');
    const { pathToFileURL } = await import('node:url');
    const chromeCandidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ];
    const chromeExe = chromeCandidates.find((p) => fs.existsSync(p));
    assert.ok(chromeExe, 'Chromium/Edge must be available for Test 12');

    const bundleUrl = pathToFileURL(path.join(ROOT, 'runtime', 'renderer.bundle.js')).href;
    const htmlPath = path.join(tmpRoot, 'verify-compact-and-settings-nav.html');
    fs.writeFileSync(htmlPath, `<!doctype html>
<html class="dark"><head><meta charset="utf-8"><style>
body { margin: 0; background: #0d1117; color: #f8fafc; font-family: sans-serif; }
.top-banner { position: fixed; top: 0; left: 0; right: 0; height: 32px; background: rgb(25, 28, 36); }
.top-right-box { position: fixed; top: 32px; right: 0; width: 96px; height: 32px; background: rgb(19, 19, 19); }
.chat-wrap { width: 820px; margin: 72px auto 0; }
.user-message-compact-row { width: 100%; height: 42px; display: flex; justify-content: flex-end; align-items: center; background: rgb(30, 35, 48); }
.compact-btn { width: 96px; height: 30px; border-radius: 999px; background: rgb(25, 30, 42); color: #fff; border: 1px solid rgba(255,255,255,0.2); }
.modal-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.85); z-index: 50; display: flex; align-items: center; justify-content: center; }
.modal-card { width: 780px; height: 520px; display: flex; border-radius: 16px; background: rgb(22, 24, 30); }
.modal-nav { width: 220px; height: 520px; background: rgb(18, 18, 22); }
.modal-nav-inner { width: 200px; height: 400px; background: rgb(14, 14, 18); }
.modal-body { flex: 1; height: 520px; background: rgb(22, 24, 30); }
</style></head><body>
<div id="top-banner" class="top-banner" role="banner">Antigravity</div>
<div id="top-right-box" class="top-right-box">icons</div>
<div id="root">
  <main style="width:1280px;height:720px;background:#111;">
    <div class="chat-wrap">
      <div id="compact-row" class="user-message-compact-row">
        <button id="compact-pill" class="compact-btn" type="button">compact</button>
      </div>
    </div>
  </main>
</div>
<pre id="out"></pre>
<script>
window.electronNative = {};
window.__AGY_WE_CONFIG__ = { apiBase: 'http://127.0.0.1:1', version: '1.2.4', buildStamp: 'verify-12' };
window.fetch = async (url) => {
  const u = String(url);
  let data = { ok: true };
  if (u.includes('/settings')) data = { ok: true, settings: { enabled: true, wallpaperId: 'wp-1', glassEnabled: true, headerGlass: false, chatCardGlass: true } };
  else if (u.includes('/inventory')) data = { ok: true, total: 1, playlists: [], wallpapers: [{ id: 'wp-1', title: 'Test', type: 'picture', files: [] }] };
  else if (u.includes('/presets')) data = { ok: true, presets: [] };
  else if (u.includes('/update/status')) data = { ok: true, update: { status: 'idle', hasUpdate: false } };
  else if (u.includes('/system-fonts')) data = { ok: true, families: [], builtin: [], builtinMono: [] };
  else if (u.includes('/telemetry/conversation')) data = { ok: true, metrics: { found: false } };
  else if (u.includes('/telemetry/dashboard')) data = { ok: true, scannedConversations: 0, totals: { all: {} } };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => data, text: async () => JSON.stringify(data) };
};
setTimeout(() => {
  const portal = document.createElement('div');
  portal.className = 'modal-backdrop';
  portal.setAttribute('data-state', 'open');
  portal.innerHTML = '<div id="dlg" role="dialog" aria-modal="true" class="modal-card"><div id="snav" class="modal-nav"><div id="snav-inner" class="modal-nav-inner"><button type="button" aria-selected="true">General</button><button type="button">Appearance</button></div></div><div class="modal-body">Settings Content</div></div>';
  document.body.appendChild(portal);
  // Check within 20ms (immediately after MutationObserver fastPrePaintClean, zero 260ms flash!)
  setTimeout(() => {
    const row = document.getElementById('compact-row');
    const pill = document.getElementById('compact-pill');
    const snav = document.getElementById('snav');
    const snavInner = document.getElementById('snav-inner');
    const dlg = document.getElementById('dlg');
    const banner = document.getElementById('top-banner');
    const rightBox = document.getElementById('top-right-box');
    document.getElementById('out').textContent = JSON.stringify({
      compactRowAttr: row.getAttribute('data-agy-we-compact-row'),
      compactPillAttr: pill.getAttribute('data-agy-we-compact-pill'),
      compactRowBg: getComputedStyle(row).backgroundColor,
      topBannerBg: getComputedStyle(banner).backgroundColor,
      topBannerFilter: getComputedStyle(banner).backdropFilter,
      topRightBg: getComputedStyle(rightBox).backgroundColor,
      settingsNavAttr: snav.getAttribute('data-agy-we-region'),
      settingsNavInnerShell: snavInner.getAttribute('data-agy-we-shell'),
      settingsNavInnerBg: getComputedStyle(snavInner).backgroundColor,
      dlgAnim: getComputedStyle(dlg).animationName,
    });
  }, 20);
}, 140);
</script>
<script src="${bundleUrl}"></script>
</body></html>`, 'utf8');

    const profDir = path.join(tmpRoot, 'chrome-prof-12');
    const res = spawnSync(chromeExe, [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      `--user-data-dir=${profDir}`,
      '--virtual-time-budget=900',
      '--dump-dom',
      pathToFileURL(htmlPath).href,
    ], { encoding: 'utf8', timeout: 10000 });
    assert.equal(res.status, 0, `Test 12 Chromium failed (err=${res.error?.code || res.status})`);
    const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(res.stdout || '');
    assert.ok(m, 'Test 12 output element missing');
    const parsed = JSON.parse(m[1]);
    assert.equal(parsed.compactRowAttr, 'clear');
    assert.equal(parsed.compactPillAttr, '1');
    assert.equal(parsed.compactRowBg, 'rgba(0, 0, 0, 0)');
    assert.equal(parsed.topBannerBg, 'rgba(0, 0, 0, 0)');
    assert.equal(parsed.topBannerFilter, 'none');
    assert.equal(parsed.topRightBg, 'rgba(0, 0, 0, 0)');
    assert.equal(parsed.settingsNavAttr, 'settings-nav');
    assert.equal(parsed.settingsNavInnerShell, 'transparent');
    assert.equal(parsed.settingsNavInnerBg, 'rgba(0, 0, 0, 0)');
    assert.equal(parsed.dlgAnim, 'none');
  });

  await runTest('13. Rapid consecutive wallpaper switching does not stack iframes, race state, or freeze', async () => {
    const wpSrc = fs.readFileSync(path.join(ROOT, 'runtime', 'renderer', 'wallpaper-layer.js'), 'utf8');
    const rendererJs = fs.readFileSync(path.join(ROOT, 'server', 'webwallgl', 'renderer.js'), 'utf8');
    assert.ok(wpSrc.includes('teardownMediaEl'), 'wallpaper-layer must synchronously tear down outgoing iframes/videos');
    assert.ok(rendererJs.includes('releasePkgCache: true'), 'webwallgl renderer must release pkg cache on destroy');

    const { spawn, spawnSync } = await import('node:child_process');
    const { pathToFileURL } = await import('node:url');
    const chromeCandidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ];
    const chromeExe = chromeCandidates.find((p) => fs.existsSync(p));
    assert.ok(chromeExe, 'Chromium/Edge must be available for Test 13');

    const bundleUrl = pathToFileURL(path.join(ROOT, 'runtime', 'renderer.bundle.js')).href;
    const htmlPath = path.join(tmpRoot, 'verify-rapid-switch.html');
    fs.writeFileSync(htmlPath, `<!doctype html>
<html class="dark"><head><meta charset="utf-8"></head><body>
<div id="root"><main style="width:1280px;height:720px;background:#111">rapid switch test</main></div>
<pre id="out"></pre>
<script>
const errs = [];
window.addEventListener('error', (e) => errs.push(String(e.message || e)));
window.addEventListener('unhandledrejection', (e) => errs.push(String(e.reason || e)));
window.electronNative = {};
window.__AGY_WE_CONFIG__ = { apiBase: '${srv.apiBase}', version: '1.2.4', buildStamp: 'verify-13' };

const synthWallpapers = [
  { id: 'sc-1', token: 't-sc-1', title: 'Scene 1', type: 'scene', mediaUrl: '/wallpaper-engine/media/t-sc-1', previewUrl: '', sceneBaseUrl: '/wallpaper-engine/scene-files/t-sc-1' },
  { id: 'web-2', token: 't-web-2', title: 'Web 2', type: 'web', mediaUrl: '/wallpaper-engine/media/t-web-2', webEntryUrl: '/wallpaper-engine/scene-files/t-web-2/index.html', previewUrl: '' },
  { id: 'vid-3', token: 't-vid-3', title: 'Video 3', type: 'video', mediaUrl: '/wallpaper-engine/media/t-vid-3', previewUrl: '' },
  { id: 'sc-4', token: 't-sc-4', title: 'Scene 4', type: 'scene', mediaUrl: '/wallpaper-engine/media/t-sc-4', previewUrl: '' },
  { id: 'web-5', token: 't-web-5', title: 'Web 5', type: 'web', mediaUrl: '/wallpaper-engine/media/t-web-5', webEntryUrl: '/wallpaper-engine/scene-files/t-web-5/index.html', previewUrl: '' },
  { id: 'sc-6', token: 't-sc-6', title: 'Scene 6', type: 'scene', mediaUrl: '/wallpaper-engine/media/t-sc-6', previewUrl: '' },
  { id: 'vid-7', token: 't-vid-7', title: 'Video 7', type: 'video', mediaUrl: '/wallpaper-engine/media/t-vid-7', previewUrl: '' },
  { id: 'sc-8', token: 't-sc-8', title: 'Scene 8', type: 'scene', mediaUrl: '/wallpaper-engine/media/t-sc-8', previewUrl: '' },
];

let persistedSettings = { enabled: true, wallpaperId: 'sc-1', sceneLive: true, switchTransition: 'fade' };
let postCount = 0;
window.fetch = async (url, opts) => {
  const u = String(url);
  let data = { ok: true };
  if (u.includes('/settings') && opts && opts.method === 'POST') {
    const idx = ++postCount;
    const body = JSON.parse(opts.body || '{}');
    // Intentionally invert network latency so earlier POSTs resolve AFTER later ones
    const delay = idx === 1 ? 180 : 15;
    await new Promise((r) => setTimeout(r, delay));
    persistedSettings = { ...persistedSettings, ...body };
    data = { ok: true, settings: { ...persistedSettings } };
  } else if (u.includes('/settings')) {
    data = { ok: true, settings: { ...persistedSettings } };
  } else if (u.includes('/inventory')) {
    data = { ok: true, total: synthWallpapers.length, playlists: [], wallpapers: synthWallpapers, webwallglAvailable: true, sceneMediaBase: '${srv.apiBase}/wallpaper-engine/scene-files' };
  } else if (u.includes('/presets')) {
    data = { ok: true, presets: [] };
  } else if (u.includes('/update/status')) {
    data = { ok: true, update: { status: 'idle', hasUpdate: false } };
  } else if (u.includes('/system-fonts')) {
    data = { ok: true, families: [], builtin: [], builtinMono: [] };
  } else if (u.includes('/telemetry/conversation')) {
    data = { ok: true, metrics: { found: false } };
  } else if (u.includes('/telemetry/dashboard')) {
    data = { ok: true, scannedConversations: 0, totals: { all: {} } };
  }
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => data, text: async () => JSON.stringify(data) };
};

let maxStageChildren = 0;
let maxIframes = 0;
setTimeout(() => {
  const st = window.__AGY_WE__ && window.__AGY_WE__.store;
  const stage = document.getElementById('agy-we-stage');
  const obs = new MutationObserver(() => {
    if (!stage) return;
    maxStageChildren = Math.max(maxStageChildren, stage.children.length);
    maxIframes = Math.max(maxIframes, stage.querySelectorAll('iframe').length);
  });
  if (stage) obs.observe(stage, { childList: true });

  // Switch rapidly across 8 wallpapers (every 25ms)
  synthWallpapers.forEach((w, idx) => {
    setTimeout(() => {
      st.updateSettings({ enabled: true, wallpaperId: w.id }, true);
    }, idx * 25);
  });

  // Also test slower 160ms consecutive Scene switches that actually mount iframes
  setTimeout(() => {
    st.updateSettings({ enabled: true, wallpaperId: 'sc-4' }, true);
  }, 420);
  setTimeout(() => {
    st.updateSettings({ enabled: true, wallpaperId: 'sc-8' }, true);
  }, 600);

  setTimeout(() => {
    obs.disconnect();
    const curWpId = st.getSettings().wallpaperId;
    const iframeCount = stage ? stage.querySelectorAll('iframe').length : -1;
    const stageChildCount = stage ? stage.children.length : -1;
    window.__AGY_WE__.destroy();
    document.getElementById('out').textContent = JSON.stringify({
      alive: true,
      errs,
      curWpId,
      iframeCount,
      stageChildCount,
      maxStageChildren,
      maxIframes,
      stageAfterDestroy: Boolean(document.getElementById('agy-we-bg-layer')),
    });
  }, 980);
}, 140);
</script>
<script src="${bundleUrl}"></script>
</body></html>`, 'utf8');

    const profDir = path.join(tmpRoot, 'chrome-prof-13');
    const res = await new Promise((resolvePromise, rejectPromise) => {
      const child = spawn(chromeExe, [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        `--user-data-dir=${profDir}`,
        '--virtual-time-budget=2200',
        '--dump-dom',
        pathToFileURL(htmlPath).href,
      ], { stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (c) => { stdout += c.toString('utf8'); });
      child.stderr.on('data', (c) => { stderr += c.toString('utf8'); });
      const timer = setTimeout(() => {
        try { child.kill(); } catch {}
        rejectPromise(new Error('Test 13 Chromium timed out'));
      }, 15000);
      child.on('error', (err) => {
        clearTimeout(timer);
        rejectPromise(err);
      });
      child.on('exit', (code) => {
        clearTimeout(timer);
        resolvePromise({ status: code, stdout, stderr });
      });
    });
    assert.equal(res.status, 0, `Test 13 Chromium failed (status=${res.status})`);
    const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(res.stdout || '');
    assert.ok(m, 'Test 13 output element missing');
    const parsed = JSON.parse(m[1]);
    assert.equal(parsed.alive, true);
    assert.deepEqual(parsed.errs, []);
    assert.equal(parsed.curWpId, 'sc-8', 'final wallpaperId must settle on sc-8 even when earlier POST resolves slower');
    assert.ok(parsed.maxIframes <= 1, `at most 1 live WebWallGL iframe may exist at once (got maxIframes=${parsed.maxIframes})`);
    assert.ok(parsed.maxStageChildren <= 1, `heavy scene/web/video transitions must never stack in #agy-we-stage (got ${parsed.maxStageChildren})`);
    assert.equal(parsed.iframeCount, 1, 'final settled scene wallpaper should mount cleanly');
    assert.equal(parsed.stageAfterDestroy, false, 'destroy() must remove background layer cleanly');
  });

  await runTest('14. Standalone shortcut sync & hardened update survival guard scripts parse and wire cleanly', async () => {
    const { execFileSync } = await import('node:child_process');
    const jsTargets = [
      path.join(ROOT, 'runtime', 'hook.cjs'),
      path.join(ROOT, 'scripts', 'post-update-guard.mjs'),
      path.join(ROOT, 'scripts', 'session-guard.mjs'),
      path.join(ROOT, 'scripts', 'status.mjs'),
    ];
    for (const file of jsTargets) {
      assert.ok(fs.existsSync(file), `missing guard script: ${file}`);
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    }

    const hookSrc = fs.readFileSync(path.join(ROOT, 'runtime', 'hook.cjs'), 'utf8');
    assert.ok(hookSrc.includes('before-quit-for-update'), 'hook.cjs must listen to autoUpdater before-quit-for-update');
    assert.ok(hookSrc.includes("'will-quit'"), 'hook.cjs must also hook will-quit');
    assert.ok(hookSrc.includes('hasUpdateArtifacts'), 'hook.cjs must detect installer.exe and pending update artifacts');

    const guardSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'post-update-guard.mjs'), 'utf8');
    assert.ok(guardSrc.includes('guard.log'), 'post-update-guard must record diagnostic log');
    assert.ok(guardSrc.includes('WE_SYNC'), 'post-update-guard must sync shortcuts via plugin-owned sync-shortcuts.ps1');
    assert.ok(guardSrc.includes('au_.exe'), 'post-update-guard must recognize NSIS child installer processes');
    assert.ok(guardSrc.includes('waitForAgyExit'), 'post-update-guard must wait for Antigravity.exe exit before retrying patch');

    const sessionSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'session-guard.mjs'), 'utf8');
    assert.ok(sessionSrc.includes('patchAsar('), 'session-guard must attempt proactive auto-heal');
    assert.ok(sessionSrc.includes('sync-shortcuts.ps1'), 'session-guard must resync shortcuts on auto-heal');

    const syncPs1 = path.join(ROOT, 'scripts', 'sync-shortcuts.ps1');
    assert.ok(fs.existsSync(syncPs1), 'standalone scripts/sync-shortcuts.ps1 must exist');
    const syncSrc = fs.readFileSync(syncPs1, 'utf8');
    assert.ok(syncSrc.includes('launch-antigravity.vbs'), 'sync-shortcuts.ps1 must point shortcuts to launch-antigravity.vbs');
    assert.ok(syncSrc.includes('-RestoreOriginal') || syncSrc.includes('$RestoreOriginal'), 'sync-shortcuts.ps1 must support -RestoreOriginal');

    const vbsSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'launch-antigravity.vbs'), 'utf8');
    assert.ok(vbsSrc.includes('nodejs\\node.exe'), 'launch-antigravity.vbs must resolve system node.exe');
  });

  console.log(`\n[verify] ALL ${passed} TESTS PASSED!`);
} finally {
  if (srv) await srv.close();
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
}
