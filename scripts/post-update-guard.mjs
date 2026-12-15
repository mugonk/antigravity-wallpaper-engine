#!/usr/bin/env node
/**
 * Unified coexistence-safe post-update survival guard for Antigravity 2.0 plugins.
 * Spawned on Antigravity before-quit via system node.exe (never Antigravity.exe when
 * Node.js is available) so the NSIS installer neither kills this guard nor gets locked.
 *
 * Responsibilities:
 * 1. Acquires a cross-plugin lock file so zh-cn & wallpaper-engine guards never race.
 * 2. Watches app.asar for up to 3 minutes; exits early (~35s) if no update actually runs.
 * 3. Once the updater writes the new unpatched app.asar and stabilizes, re-applies all
 *    installed plugin hooks (zh-cn first for clean app.asar.bak, then wallpaper-engine)
 *    and re-syncs smart shortcuts.
 * 4. If the updater already launched the brand-new unpatched Antigravity.exe before hooks
 *    could be loaded, restarts Antigravity.exe cleanly once so both plugins take effect.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { readAsar } from './patch-asar.mjs';

const LOCAL_APP_DATA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const AGY_DIR = path.join(LOCAL_APP_DATA, 'Programs', 'antigravity');
const AGY_EXE = path.join(AGY_DIR, 'Antigravity.exe');
const ASAR_PATH = path.join(AGY_DIR, 'resources', 'app.asar');
const PLUGINS_ROOT = path.join(os.homedir(), '.gemini', 'config', 'plugins');

const ZH_DIR = path.join(PLUGINS_ROOT, 'antigravity-zh-cn');
const WE_DIR = path.join(PLUGINS_ROOT, 'antigravity-wallpaper-engine');
const ZH_PATCH = path.join(ZH_DIR, 'scripts', 'patch-asar.mjs');
const WE_PATCH = path.join(WE_DIR, 'scripts', 'patch-asar.mjs');
const ZH_SYNC = path.join(ZH_DIR, 'scripts', 'sync-shortcuts.ps1');
const ZH_HEARTBEAT = path.join(ZH_DIR, 'runtime', '.heartbeat.json');
const WE_HEARTBEAT = path.join(WE_DIR, 'runtime', '.heartbeat.json');

const ZH_MARKER = '/* AGY_ZH_CN_HOOK_V1 */';
const WE_MARKER = '/* AGY_WE_HOOK_V1 */';
const LOCK_PATH = path.join(os.tmpdir(), 'agy-plugins-post-update-guard.lock');

const SELF_IS_ELECTRON =
  process.env.AGY_GUARD_SELF_IS_ELECTRON === '1' ||
  path.basename(process.execPath || '').toLowerCase() === 'antigravity.exe';

const INTERVAL_MS = 1500;
const IDLE_EXIT_MS = 35000;
const MAX_WAIT_MS = 180000;
const LOCK_TTL_MS = 240000;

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
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now() }), 'utf8');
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

function scanProcesses() {
  if (process.platform !== 'win32') {
    return { updaterRunning: false, agyPids: [] };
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
      } else if (
        name === 'antigravity-x64.exe' ||
        name === 'installer.exe' ||
        name === 'elevate.exe' ||
        (name.includes('antigravity') && name.includes('setup'))
      ) {
        updaterRunning = true;
      }
    }
    return { updaterRunning, agyPids };
  } catch {
    return { updaterRunning: false, agyPids: [] };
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
    if (Number.isFinite(ts) && ts < guardStartMs - 15000) return false;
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
  if (process.platform !== 'win32' || !fs.existsSync(ZH_SYNC)) return;
  try {
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ZH_SYNC], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 15000,
    });
  } catch {}
}

async function waitAsarStable() {
  let prevSig = '';
  for (let i = 0; i < 15; i += 1) {
    const sig = readAsarSig();
    const info = inspectHooks();
    if (sig && sig === prevSig && info.valid) {
      return info;
    }
    prevSig = sig;
    await sleep(800);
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

function restartAntigravityClean(hasZh, hasWe) {
  if (SELF_IS_ELECTRON || process.platform !== 'win32') return false;
  try {
    execFileSync('taskkill', ['/IM', 'Antigravity.exe', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 8000,
    });
  } catch {}
  return new Promise((resolve) => {
    setTimeout(() => {
      try {
        applyAllInstalledHooks(hasZh, hasWe);
        if (fs.existsSync(AGY_EXE)) {
          const child = spawn(AGY_EXE, [], { detached: true, stdio: 'ignore' });
          child.unref();
        }
      } catch {}
      resolve(true);
    }, 1400);
  });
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
  let sawUpdateActivity = false;

  await sleep(2500);
  let elapsed = 2500;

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
      // Wait for installer to finish writing app.asar before modifying it
      if (procs.updaterRunning) {
        await sleep(INTERVAL_MS);
        elapsed += INTERVAL_MS;
        continue;
      }

      const stableInfo = await waitAsarStable();
      applyAllInstalledHooks(hasZh, hasWe);

      const afterPatch = inspectHooks();
      const stillMissing =
        (hasZh && !afterPatch.zhPatched) || (hasWe && !afterPatch.wePatched);

      // Give a newly-launched Antigravity.exe a moment to write its heartbeat if it was already patched
      await sleep(2500);
      const postProcs = scanProcesses();
      if (postProcs.updaterRunning) {
        await sleep(INTERVAL_MS);
        elapsed += INTERVAL_MS;
        continue;
      }

      const needRestart =
        stillMissing ||
        (postProcs.agyPids.length > 0 &&
          !isRunningAgyLoadedHooks(
            postProcs.agyPids,
            afterPatch.appVersion || stableInfo.appVersion,
            guardStartMs,
            hasZh,
            hasWe
          ));

      if (needRestart && !SELF_IS_ELECTRON) {
        await restartAntigravityClean(hasZh, hasWe);
      }
      return;
    }

    if (!sawUpdateActivity && elapsed >= IDLE_EXIT_MS) {
      return;
    }

    await sleep(INTERVAL_MS);
    elapsed += INTERVAL_MS;
  }
}

run()
  .catch(() => {})
  .finally(() => {
    releaseLock();
  });
