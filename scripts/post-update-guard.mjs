#!/usr/bin/env node
/**
 * Unified coexistence-safe post-update survival guard for Antigravity 2.0 plugins.
 * Spawned on Antigravity before-quit-for-update / before-quit / will-quit via system
 * node.exe (never Antigravity.exe when Node.js is available) so the NSIS installer
 * neither kills this guard nor gets locked.
 *
 * Responsibilities:
 * 1. Acquires a cross-plugin lock file so sibling guards never race.
 * 2. Watches app.asar for up to 5 minutes; writes diagnostic breadcrumbs to
 *    ~/.antigravity-wallpaper-engine/guard.log for post-mortem traceability.
 * 3. Once the installer finishes replacing app.asar and exits, re-applies all
 *    installed plugin hooks (zh-cn first if present, then wallpaper-engine) and
 *    re-syncs smart shortcuts using this plugin's own sync-shortcuts.ps1.
 * 4. If the installer already launched an unpatched Antigravity.exe or held a
 *    transient file lock, retries cleanly (up to 5 rounds) to stop Antigravity,
 *    wait for process exit, patch + verify app.asar, sync shortcuts, and relaunch.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readAsar } from './patch-asar.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOCAL_APP_DATA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const AGY_DIR = path.join(LOCAL_APP_DATA, 'Programs', 'antigravity');
const AGY_EXE = path.join(AGY_DIR, 'Antigravity.exe');
const ASAR_PATH = path.join(AGY_DIR, 'resources', 'app.asar');
const PLUGINS_ROOT = path.join(os.homedir(), '.gemini', 'config', 'plugins');

const ZH_DIR = path.join(PLUGINS_ROOT, 'antigravity-zh-cn');
const WE_DIR = path.join(PLUGINS_ROOT, 'antigravity-wallpaper-engine');
const ZH_PATCH = path.join(ZH_DIR, 'scripts', 'patch-asar.mjs');
const WE_PATCH = fs.existsSync(path.join(__dirname, 'patch-asar.mjs'))
  ? path.join(__dirname, 'patch-asar.mjs')
  : path.join(WE_DIR, 'scripts', 'patch-asar.mjs');
const WE_SYNC = fs.existsSync(path.join(__dirname, 'sync-shortcuts.ps1'))
  ? path.join(__dirname, 'sync-shortcuts.ps1')
  : path.join(WE_DIR, 'scripts', 'sync-shortcuts.ps1');
const ZH_SYNC = path.join(ZH_DIR, 'scripts', 'sync-shortcuts.ps1');
const ZH_HEARTBEAT = path.join(ZH_DIR, 'runtime', '.heartbeat.json');
const WE_HEARTBEAT = path.join(WE_DIR, 'runtime', '.heartbeat.json');

const LOG_DIR = path.join(os.homedir(), '.antigravity-wallpaper-engine');
const LOG_PATH = path.join(LOG_DIR, 'guard.log');

const ZH_MARKER = '/* AGY_ZH_CN_HOOK_V1 */';
const WE_MARKER = '/* AGY_WE_HOOK_V1 */';
const LOCK_PATH = path.join(os.tmpdir(), 'agy-plugins-post-update-guard.lock');

const SELF_IS_ELECTRON =
  process.env.AGY_GUARD_SELF_IS_ELECTRON === '1' ||
  path.basename(process.execPath || '').toLowerCase() === 'antigravity.exe';

const ARGV = process.argv.slice(2);
const reasonIdx = ARGV.indexOf('--reason');
const TRIGGER_REASON = reasonIdx !== -1 && ARGV[reasonIdx + 1] ? ARGV[reasonIdx + 1] : 'quit';
const IS_EXPLICIT_UPDATE = TRIGGER_REASON === 'update-event';

const INTERVAL_MS = 1500;
const IDLE_EXIT_MS = IS_EXPLICIT_UPDATE ? 300000 : 65000;
const MAX_WAIT_MS = 300000;
const LOCK_TTL_MS = 360000;

function log(msg) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const line = `[${new Date().toISOString()}] [pid=${process.pid}] ${msg}\n`;
    let existing = '';
    try {
      if (fs.existsSync(LOG_PATH)) {
        existing = fs.readFileSync(LOG_PATH, 'utf8');
      }
    } catch {}
    const lines = (existing + line).split(/\r?\n/).filter(Boolean);
    const trimmed = lines.slice(-120).join('\n') + '\n';
    fs.writeFileSync(LOG_PATH, trimmed, 'utf8');
  } catch {}
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

function acquireLock() {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = fs.openSync(LOCK_PATH, 'wx');
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now(), reason: TRIGGER_REASON }), 'utf8');
      fs.closeSync(fd);
      return true;
    } catch (err) {
      if (!err || err.code !== 'EEXIST') return true;
      try {
        const raw = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'));
        const age = Date.now() - Number(raw?.startedAt || 0);
        if (age >= 0 && age < LOCK_TTL_MS && isPidAlive(Number(raw?.pid))) {
          return false;
        }
      } catch {}
      try { fs.unlinkSync(LOCK_PATH); } catch {}
    }
  }
  return false;
}

function releaseLock() {
  try {
    if (!fs.existsSync(LOCK_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'));
    if (Number(raw?.pid) === process.pid) {
      fs.unlinkSync(LOCK_PATH);
    }
  } catch {}
}

function readAsarSig() {
  try {
    const st = fs.statSync(ASAR_PATH);
    return `${st.size}:${Math.round(st.mtimeMs)}`;
  } catch {
    return '';
  }
}

function inspectHooks() {
  if (!fs.existsSync(ASAR_PATH)) {
    return { exists: false, valid: false, appVersion: '', zhPatched: false, wePatched: false };
  }
  try {
    const { buf, header, dataOffset } = readAsar(ASAR_PATH);
    let appVersion = '';
    try {
      const pkgEntry = header?.files?.['package.json'];
      if (pkgEntry && pkgEntry.offset !== undefined) {
        const pkg = JSON.parse(
          buf
            .subarray(dataOffset + Number(pkgEntry.offset), dataOffset + Number(pkgEntry.offset) + Number(pkgEntry.size))
            .toString('utf8')
        );
        if (typeof pkg?.version === 'string') appVersion = pkg.version.trim();
      }
    } catch {}
    const mainEntry = header?.files?.dist?.files?.['main.js'];
    if (!mainEntry || mainEntry.offset === undefined) {
      return { exists: true, valid: false, appVersion, zhPatched: false, wePatched: false };
    }
    const mainSrc = buf
      .subarray(dataOffset + Number(mainEntry.offset), dataOffset + Number(mainEntry.offset) + Number(mainEntry.size))
      .toString('utf8');
    return {
      exists: true,
      valid: true,
      appVersion,
      zhPatched: mainSrc.includes(ZH_MARKER),
      wePatched: mainSrc.includes(WE_MARKER),
    };
  } catch {
    return { exists: true, valid: false, appVersion: '', zhPatched: false, wePatched: false };
  }
}

function isUpdaterProcessName(name) {
  if (!name) return false;
  if (
    name === 'antigravity-x64.exe' ||
    name === 'installer.exe' ||
    name === 'elevate.exe' ||
    name === 'au_.exe' ||
    name === 'un_a.exe' ||
    name === 'uninstall antigravity.exe'
  ) {
    return true;
  }
  if (name.includes('antigravity') && (name.includes('setup') || name.includes('install') || name.includes('update'))) {
    return true;
  }
  return false;
}

function scanProcesses() {
  if (process.platform !== 'win32') {
    return { updaterRunning: false, agyPids: [], scanOk: true };
  }
  try {
    const out = execFileSync('tasklist', ['/NH', '/FO', 'CSV'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000,
    });
    let updaterRunning = false;
    const agyPids = [];
    for (const line of out.split(/\r?\n/)) {
      if (!line.startsWith('"')) continue;
      const parts = line.split('","').map((s) => s.replace(/^"|"$/g, ''));
      const name = (parts[0] || '').toLowerCase();
      const pid = Number(parts[1]);
      if (!name || pid === process.pid) continue;
      if (name === 'antigravity.exe' && Number.isInteger(pid) && pid > 0) {
        agyPids.push(pid);
      } else if (isUpdaterProcessName(name)) {
        updaterRunning = true;
      }
    }
    return { updaterRunning, agyPids, scanOk: true };
  } catch {
    return { updaterRunning: false, agyPids: [], scanOk: false };
  }
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function isRunningAgyLoadedHooks(agyPids, curAppVer, guardStartMs, hasZh, hasWe) {
  if (!agyPids.length) return true;
  const pidSet = new Set(agyPids);
  const checkOne = (hbPath) => {
    const hb = readJsonSafe(hbPath);
    if (!hb || !pidSet.has(Number(hb.pid))) return false;
    if (curAppVer && hb.appVersion && hb.appVersion !== curAppVer) return false;
    const ts = Date.parse(hb.startedAt || hb.updatedAt || '');
    if (Number.isFinite(ts) && ts < guardStartMs - 10000) return false;
    return true;
  };
  if (hasZh && !checkOne(ZH_HEARTBEAT)) return false;
  if (hasWe && !checkOne(WE_HEARTBEAT)) return false;
  return true;
}

function runPatchScript(scriptPath) {
  if (!fs.existsSync(scriptPath)) return true;
  try {
    const childEnv = Object.assign({}, process.env);
    if (SELF_IS_ELECTRON) {
      childEnv.ELECTRON_RUN_AS_NODE = '1';
    } else {
      delete childEnv.ELECTRON_RUN_AS_NODE;
    }
    execFileSync(process.execPath, [scriptPath, '--quiet'], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 15000,
      env: childEnv,
    });
    return true;
  } catch {
    return false;
  }
}

function syncShortcuts() {
  if (process.platform !== 'win32') return;
  const targetSync = fs.existsSync(WE_SYNC) ? WE_SYNC : (fs.existsSync(ZH_SYNC) ? ZH_SYNC : '');
  if (!targetSync) return;
  try {
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', targetSync], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 15000,
    });
  } catch {}
}

async function waitAsarStable() {
  let prevSig = '';
  for (let i = 0; i < 20; i += 1) {
    const sig = readAsarSig();
    const info = inspectHooks();
    if (sig && sig === prevSig && info.valid) {
      return info;
    }
    prevSig = sig;
    await sleep(750);
  }
  return inspectHooks();
}

function applyAllInstalledHooks(hasZh, hasWe) {
  let ok = true;
  if (hasZh) ok = runPatchScript(ZH_PATCH) && ok;
  if (hasWe) ok = runPatchScript(WE_PATCH) && ok;
  syncShortcuts();
  return ok;
}

async function waitForAgyExit(maxWaitMs = 6000) {
  let waited = 0;
  while (waited < maxWaitMs) {
    const procs = scanProcesses();
    if (procs.scanOk && procs.agyPids.length === 0) return true;
    await sleep(400);
    waited += 400;
  }
  return false;
}

async function restartAntigravityClean(hasZh, hasWe) {
  if (SELF_IS_ELECTRON || process.platform !== 'win32') return false;
  for (let round = 1; round <= 5; round += 1) {
    log(`clean restart round ${round}: terminating unpatched Antigravity.exe`);
    try {
      execFileSync('taskkill', ['/IM', 'Antigravity.exe', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: 8000,
      });
    } catch {}

    await waitForAgyExit(6000);
    await sleep(600);

    applyAllInstalledHooks(hasZh, hasWe);
    const verified = inspectHooks();
    const okZh = !hasZh || verified.zhPatched;
    const okWe = !hasWe || verified.wePatched;
    log(`clean restart round ${round}: verified app=${verified.appVersion} we=${verified.wePatched} zh=${verified.zhPatched}`);

    if (okZh && okWe) {
      try {
        if (fs.existsSync(AGY_EXE)) {
          const child = spawn(AGY_EXE, [], { detached: true, stdio: 'ignore' });
          child.unref();
          log(`relaunched Antigravity.exe cleanly`);
        }
      } catch (err) {
        log(`relaunch error: ${err?.message || err}`);
      }
      return true;
    }
    await sleep(1000);
  }
  log('clean restart exhausted retries without verifying hooks');
  return false;
}

async function run() {
  if (!acquireLock()) return;
  process.on('exit', releaseLock);

  const guardStartMs = Date.now();
  const hasZh = fs.existsSync(ZH_PATCH);
  const hasWe = fs.existsSync(WE_PATCH);
  if (!hasZh && !hasWe) return;

  const initialInfo = inspectHooks();
  const initialSig = readAsarSig();
  let sawUpdateActivity = IS_EXPLICIT_UPDATE;

  log(`started reason=${TRIGGER_REASON} node=${process.execPath} hasWe=${hasWe} hasZh=${hasZh} initialVer=${initialInfo.appVersion} sig=${initialSig}`);

  await sleep(2000);
  let elapsed = 2000;

  while (elapsed < MAX_WAIT_MS) {
    const procs = scanProcesses();
    const curSig = readAsarSig();
    const info = inspectHooks();

    if (
      procs.updaterRunning ||
      !info.exists ||
      (curSig && initialSig && curSig !== initialSig) ||
      (info.appVersion && initialInfo.appVersion && info.appVersion !== initialInfo.appVersion)
    ) {
      sawUpdateActivity = true;
    }

    const missingZh = hasZh && !info.zhPatched;
    const missingWe = hasWe && !info.wePatched;

    if (info.exists && info.valid && (missingZh || missingWe)) {
      if (procs.updaterRunning) {
        await sleep(INTERVAL_MS);
        elapsed += INTERVAL_MS;
        continue;
      }

      log(`detected unpatched app.asar ver=${info.appVersion} missingWe=${missingWe} missingZh=${missingZh} agyPids=[${procs.agyPids.join(',')}]`);
      const stableInfo = await waitAsarStable();

      // Re-check installer did not resume while waiting for stability
      if (scanProcesses().updaterRunning) {
        await sleep(INTERVAL_MS);
        elapsed += INTERVAL_MS;
        continue;
      }

      applyAllInstalledHooks(hasZh, hasWe);
      const afterPatch = inspectHooks();
      const stillMissing =
        (hasZh && !afterPatch.zhPatched) || (hasWe && !afterPatch.wePatched);
      log(`direct patch attempt done: ver=${afterPatch.appVersion} we=${afterPatch.wePatched} zh=${afterPatch.zhPatched} stillMissing=${stillMissing}`);

      // Wait briefly to see whether installer launched Antigravity.exe and whether it loaded hooks
      await sleep(3000);
      const postProcs = scanProcesses();
      if (postProcs.updaterRunning) {
        await sleep(INTERVAL_MS);
        elapsed += INTERVAL_MS;
        continue;
      }

      const loadedOk = isRunningAgyLoadedHooks(
        postProcs.agyPids,
        afterPatch.appVersion || stableInfo.appVersion,
        guardStartMs,
        hasZh,
        hasWe
      );
      const needRestart = stillMissing || (postProcs.agyPids.length > 0 && !loadedOk);
      log(`post-check agyPids=[${postProcs.agyPids.join(',')}] loadedOk=${loadedOk} needRestart=${needRestart}`);

      if (needRestart && !SELF_IS_ELECTRON) {
        await restartAntigravityClean(hasZh, hasWe);
      } else {
        syncShortcuts();
      }
      log('guard finished after update');
      return;
    }

    if (!sawUpdateActivity && elapsed >= IDLE_EXIT_MS) {
      log(`idle exit after ${elapsed}ms without update activity`);
      return;
    }

    await sleep(INTERVAL_MS);
    elapsed += INTERVAL_MS;
  }

  log(`timeout exit after ${MAX_WAIT_MS}ms`);
}

run()
  .catch((err) => {
    log(`fatal error: ${err?.message || err}`);
  })
  .finally(() => {
    releaseLock();
  });
