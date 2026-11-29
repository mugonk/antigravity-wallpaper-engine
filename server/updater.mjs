/**
 * Built-in GitHub Release Hot-Updater for Antigravity Wallpaper Engine.
 *
 * Features:
 *  - Zero third-party dependencies, pure Node ESM
 *  - Checks `mugonk/antigravity-wallpaper-engine` latest GitHub Release
 *    (with OS proxy fallback via PowerShell/curl & rate-limit redirect fallback)
 *  - Verifies ZIP magic header, size bounds, optional SHA-256 digest & plugin manifest
 *  - Preserves user settings/uploads (`~/.antigravity-wallpaper-engine/`),
 *    runtime/.heartbeat.json, and existing `node_modules` when updating from source zipballs
 *  - Coordinates with `runtime/hook.cjs` via `.update-in-progress` lock file for
 *    atomic replacement + zero-restart hot-reload & automatic rollback on copy failure
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const DEFAULT_REPO_OWNER = 'mugonk';
export const DEFAULT_REPO_NAME = 'antigravity-wallpaper-engine';
export const EXPECTED_PLUGIN_NAME = 'antigravity-wallpaper-engine';
const MAX_ZIP_BYTES = 80 * 1024 * 1024;
const CHECK_CACHE_MS = 6 * 3600_000;

const CORE_PAYLOAD_ITEMS = [
  'plugin.json',
  'package.json',
  'package-lock.json',
  'hooks.json',
  'LICENSE',
  'README.md',
  'assets',
  'skills',
  'scripts',
  'server',
  'runtime',
];

export function normalizeVersion(raw) {
  return String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .replace(/\s+/g, '');
}

export function compareSemver(a, b) {
  const parse = (v) => {
    const clean = normalizeVersion(v);
    const [core, pre = ''] = clean.split('-', 2);
    const parts = core.split('.').map((x) => {
      const n = Number.parseInt(x, 10);
      return Number.isFinite(n) ? n : 0;
    });
    while (parts.length < 3) parts.push(0);
    return { parts: parts.slice(0, 3), pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (pa.parts[i] !== pb.parts[i]) return pa.parts[i] > pb.parts[i] ? 1 : -1;
  }
  if (pa.pre === pb.pre) return 0;
  if (!pa.pre) return 1;
  if (!pb.pre) return -1;
  return pa.pre > pb.pre ? 1 : -1;
}

export function readInstalledVersion(pluginDir) {
  for (const name of ['plugin.json', 'package.json']) {
    try {
      const p = join(pluginDir, name);
      if (!existsSync(p)) continue;
      const manifest = JSON.parse(readFileSync(p, 'utf8'));
      const v = normalizeVersion(manifest?.version || '');
      if (v) return v;
    } catch {}
  }
  return '0.0.0';
}

export function resolveRepoSlug(owner, repo) {
  const envOverride = String(process.env.AGY_WE_UPDATE_REPO || '').trim();
  if (envOverride && envOverride.includes('/')) {
    const [o, r] = envOverride.split('/', 2).map((s) => s.trim());
    if (o && r) return { owner: o, repo: r };
  }
  return {
    owner: owner || DEFAULT_REPO_OWNER,
    repo: repo || DEFAULT_REPO_NAME,
  };
}

export function pickReleaseZipAsset(release) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const preferred =
    assets.find((a) => /antigravity-wallpaper-engine.*win.*\.zip$/i.test(String(a?.name || '')) && a?.browser_download_url) ||
    assets.find((a) => /antigravity-wallpaper-engine.*\.zip$/i.test(String(a?.name || '')) && a?.browser_download_url) ||
    assets.find((a) => /\.zip$/i.test(String(a?.name || '')) && a?.browser_download_url);

  if (preferred) {
    const digest = typeof preferred.digest === 'string' && preferred.digest.startsWith('sha256:')
      ? preferred.digest.slice('sha256:'.length).trim().toLowerCase()
      : '';
    return {
      name: String(preferred.name),
      url: String(preferred.browser_download_url),
      size: Number(preferred.size) || 0,
      sha256: /^[0-9a-f]{64}$/.test(digest) ? digest : '',
    };
  }
  if (release?.zipball_url) {
    return {
      name: `antigravity-wallpaper-engine-${release.tag_name || 'latest'}.zip`,
      url: String(release.zipball_url),
      size: 0,
      sha256: '',
    };
  }
  return null;
}

async function fetchJsonWithProxyFallback(url, timeoutMs = 10_000) {
  const headers = {
    'User-Agent': 'antigravity-wallpaper-engine-updater',
    Accept: 'application/vnd.github+json',
  };
  try {
    const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
    if (res.ok) return await res.json();
    if (res.status === 404) throw new Error('HTTP_404');
    if (res.status === 403 || res.status === 429) throw new Error('HTTP_RATE_LIMIT');
    throw new Error(`HTTP_${res.status}`);
  } catch (fetchErr) {
    if (String(fetchErr?.message || '').startsWith('HTTP_')) throw fetchErr;
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync(
        'powershell',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '$ProgressPreference="SilentlyContinue"; $r = Invoke-WebRequest -UseBasicParsing -Uri $env:AGY_WE_URL -Headers @{"User-Agent"="antigravity-wallpaper-engine-updater";"Accept"="application/vnd.github+json"} -TimeoutSec 12; Write-Output $r.Content',
        ],
        {
          env: { ...process.env, AGY_WE_URL: url },
          maxBuffer: 4 * 1024 * 1024,
          timeout: timeoutMs + 4000,
          windowsHide: true,
        }
      );
      return JSON.parse(stdout);
    }
    const { stdout } = await execFileAsync(
      'curl',
      ['-fsSL', '--max-time', '12', '-H', 'User-Agent: antigravity-wallpaper-engine-updater', '-H', 'Accept: application/vnd.github+json', url],
      { maxBuffer: 4 * 1024 * 1024, timeout: timeoutMs + 4000 }
    );
    return JSON.parse(stdout);
  }
}

async function resolveLatestViaRedirect(owner, repo, timeoutMs = 10_000) {
  const latestWebUrl = `https://github.com/${owner}/${repo}/releases/latest`;
  let finalUrl = '';
  try {
    const res = await fetch(latestWebUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': 'antigravity-wallpaper-engine-updater' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    finalUrl = res.url || '';
    await res.body?.cancel();
  } catch {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync(
        'powershell',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '$ProgressPreference="SilentlyContinue"; $r = Invoke-WebRequest -UseBasicParsing -MaximumRedirection 5 -Uri $env:AGY_WE_URL -TimeoutSec 12; Write-Output $r.BaseResponse.ResponseUri.AbsoluteUri',
        ],
        { env: { ...process.env, AGY_WE_URL: latestWebUrl }, timeout: timeoutMs + 4000, windowsHide: true }
      );
      finalUrl = stdout.trim();
    } else {
      const { stdout } = await execFileAsync(
        'curl',
        ['-fsSL', '-o', '/dev/null', '-w', '%{url_effective}', '--max-time', '12', '-H', 'User-Agent: antigravity-wallpaper-engine-updater', latestWebUrl],
        { timeout: timeoutMs + 4000 }
      );
      finalUrl = stdout.trim();
    }
  }
  const m = /\/releases\/tag\/([^/?#]+)/i.exec(finalUrl);
  if (!m) throw new Error('无法解析 GitHub 最新版本标签');
  const tag = decodeURIComponent(m[1]);
  return {
    tag_name: tag,
    name: `Antigravity Wallpaper Engine ${tag}`,
    html_url: `https://github.com/${owner}/${repo}/releases/tag/${encodeURIComponent(tag)}`,
    published_at: '',
    body: '',
    zipball_url: `https://github.com/${owner}/${repo}/archive/refs/tags/${encodeURIComponent(tag)}.zip`,
    assets: [],
  };
}

async function downloadFileWithProxyFallback(url, destPath, timeoutMs = 60_000) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'antigravity-wallpaper-engine-updater' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`下载失败 (HTTP ${res.status})`);
    const ab = await res.arrayBuffer();
    if (ab.byteLength === 0 || ab.byteLength > MAX_ZIP_BYTES) {
      throw new Error('更新包体积异常');
    }
    writeFileSync(destPath, Buffer.from(ab));
    return destPath;
  } catch (fetchErr) {
    if (String(fetchErr?.message || '').startsWith('下载失败') || String(fetchErr?.message || '').includes('体积异常')) {
      throw fetchErr;
    }
    if (process.platform === 'win32') {
      await execFileAsync(
        'powershell',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '$ProgressPreference="SilentlyContinue"; Invoke-WebRequest -UseBasicParsing -Uri $env:AGY_WE_URL -Headers @{"User-Agent"="antigravity-wallpaper-engine-updater"} -OutFile $env:AGY_WE_OUT -TimeoutSec 60',
        ],
        {
          env: { ...process.env, AGY_WE_URL: url, AGY_WE_OUT: destPath },
          timeout: timeoutMs + 6000,
          windowsHide: true,
        }
      );
      return destPath;
    }
    await execFileAsync(
      'curl',
      ['-fsSL', '--max-time', '60', '-H', 'User-Agent: antigravity-wallpaper-engine-updater', '-o', destPath, url],
      { timeout: timeoutMs + 6000 }
    );
    return destPath;
  }
}

export async function extractZipArchive(zipPath, destDir) {
  mkdirSync(destDir, { recursive: true });
  if (process.platform === 'win32') {
    await execFileAsync(
      'powershell',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '$ProgressPreference="SilentlyContinue"; Expand-Archive -LiteralPath $env:AGY_WE_ZIP -DestinationPath $env:AGY_WE_DEST -Force',
      ],
      {
        env: { ...process.env, AGY_WE_ZIP: zipPath, AGY_WE_DEST: destDir },
        timeout: 45_000,
        windowsHide: true,
      }
    );
    return;
  }
  try {
    await execFileAsync('unzip', ['-oq', zipPath, '-d', destDir], { timeout: 45_000 });
  } catch {
    await execFileAsync('python3', ['-m', 'zipfile', '-e', zipPath, destDir], { timeout: 45_000 });
  }
}

function locateExtractedPluginRoot(extractDir) {
  const isPluginRoot = (dir) =>
    existsSync(join(dir, 'plugin.json')) && existsSync(join(dir, 'server', 'index.mjs'));
  if (isPluginRoot(extractDir)) return extractDir;
  for (const name of readdirSync(extractDir)) {
    const child = join(extractDir, name);
    try {
      if (statSync(child).isDirectory() && isPluginRoot(child)) return child;
    } catch {}
  }
  return null;
}

function fileSha256OrEmpty(filePath) {
  try {
    if (!existsSync(filePath)) return '';
    return createHash('sha256').update(readFileSync(filePath)).digest('hex');
  } catch {
    return '';
  }
}

export async function applyUpdateFromZip({
  zipPath,
  pluginDir,
  expectedSha256 = '',
  expectedPluginName = EXPECTED_PLUGIN_NAME,
}) {
  const targetDir = resolve(pluginDir);
  if (!existsSync(zipPath)) throw new Error('更新压缩包不存在');
  const buf = readFileSync(zipPath);
  if (buf.length < 22 || buf.length > MAX_ZIP_BYTES) throw new Error('更新压缩包大小无效');
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error('下载的文件不是有效的 ZIP 压缩包');

  if (expectedSha256) {
    const actual = createHash('sha256').update(buf).digest('hex').toLowerCase();
    if (actual !== expectedSha256.toLowerCase()) {
      throw new Error('更新包 SHA-256 校验失败，已中止更新');
    }
  }

  const stageDir = mkdtempSync(join(tmpdir(), 'agy-we-upd-'));
  const extractDir = join(stageDir, 'extracted');
  const backupDir = join(stageDir, 'backup');
  const lockFile = join(targetDir, '.update-in-progress');
  let lockCreated = false;

  try {
    await extractZipArchive(zipPath, extractDir);
    const pkgRoot = locateExtractedPluginRoot(extractDir);
    if (!pkgRoot) throw new Error('更新包缺少有效的 plugin.json 或 server/index.mjs');

    const nextManifest = JSON.parse(readFileSync(join(pkgRoot, 'plugin.json'), 'utf8'));
    if (expectedPluginName && nextManifest?.name !== expectedPluginName) {
      throw new Error(`插件名称不匹配 (${nextManifest?.name || 'unknown'})`);
    }
    const nextVersion = normalizeVersion(nextManifest?.version || '');
    if (!nextVersion) throw new Error('更新包版本号无效');

    // If updating from a source zipball that omitted renderer.bundle.js, build it in staging before touching targetDir
    const stagedBundle = join(pkgRoot, 'runtime', 'renderer.bundle.js');
    const stagedBundler = join(pkgRoot, 'runtime', 'bundle-renderer.mjs');
    if (!existsSync(stagedBundle) && existsSync(stagedBundler)) {
      await execFileAsync(process.execPath, [stagedBundler], {
        cwd: pkgRoot,
        timeout: 20_000,
        windowsHide: true,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      });
    }
    if (!existsSync(stagedBundle)) {
      throw new Error('更新包缺少 runtime/renderer.bundle.js 且无法自动构建');
    }

    const prevHookHash = fileSha256OrEmpty(join(targetDir, 'runtime', 'hook.cjs'));
    const nextHookHash = fileSha256OrEmpty(join(pkgRoot, 'runtime', 'hook.cjs'));
    const hookChanged = Boolean(prevHookHash && nextHookHash && prevHookHash !== nextHookHash);

    // Include node_modules only when present in the new release archive (portable bundle); otherwise preserve existing
    const payloadItems = [...CORE_PAYLOAD_ITEMS];
    if (existsSync(join(pkgRoot, 'node_modules'))) {
      payloadItems.push('node_modules');
    }

    // Snapshot existing payload for automatic rollback on any copy failure
    mkdirSync(backupDir, { recursive: true });
    for (const item of payloadItems) {
      const existing = join(targetDir, item);
      if (existsSync(existing)) {
        cpSync(existing, join(backupDir, item), {
          recursive: true,
          force: true,
          filter: (src) => basename(src) !== '.heartbeat.json',
        });
      }
    }

    // Pause hook.cjs hot-reload watchers while replacing files atomically
    mkdirSync(targetDir, { recursive: true });
    writeFileSync(lockFile, String(Date.now()), 'utf8');
    lockCreated = true;

    try {
      for (const item of payloadItems) {
        const srcItem = join(pkgRoot, item);
        if (!existsSync(srcItem)) continue;
        cpSync(srcItem, join(targetDir, item), {
          recursive: true,
          force: true,
          filter: (src) => basename(src) !== '.heartbeat.json',
        });
      }
    } catch (copyErr) {
      for (const item of payloadItems) {
        const bakItem = join(backupDir, item);
        if (existsSync(bakItem)) {
          try {
            cpSync(bakItem, join(targetDir, item), {
              recursive: true,
              force: true,
              filter: (src) => basename(src) !== '.heartbeat.json',
            });
          } catch {}
        }
      }
      throw new Error(`写入更新文件失败，已自动回滚原版本：${copyErr.message}`);
    }

    return {
      ok: true,
      version: nextVersion,
      pluginDir: targetDir,
      hookChanged,
      appliedItems: payloadItems.filter((i) => existsSync(join(pkgRoot, i))),
    };
  } finally {
    if (lockCreated) {
      try { unlinkSync(lockFile); } catch {}
    }
    try { rmSync(stageDir, { recursive: true, force: true }); } catch {}
  }
}

export function createPluginUpdater({
  pluginDir,
  owner,
  repo,
  onUpdated,
  fetchRelease,
  downloadAsset,
} = {}) {
  const slug = resolveRepoSlug(owner, repo);
  let state = {
    status: 'idle', // 'idle' | 'checking' | 'available' | 'up-to-date' | 'updating' | 'updated' | 'error'
    repo: `${slug.owner}/${slug.repo}`,
    currentVersion: readInstalledVersion(pluginDir),
    latestVersion: '',
    hasUpdate: false,
    releaseTitle: '',
    releaseNotes: '',
    releaseUrl: `https://github.com/${slug.owner}/${slug.repo}/releases`,
    downloadUrl: '',
    assetName: '',
    assetSize: 0,
    assetSha256: '',
    publishedAt: '',
    checkedAt: 0,
    hookChanged: false,
    error: '',
  };
  let inflightCheck = null;
  let inflightUpdate = null;

  const getState = () => ({ ...state, currentVersion: readInstalledVersion(pluginDir) });

  const checkForUpdate = async ({ force = false } = {}) => {
    const now = Date.now();
    if (!force && state.checkedAt > 0 && now - state.checkedAt < CHECK_CACHE_MS && state.status !== 'error') {
      return getState();
    }
    if (inflightCheck) return inflightCheck;

    const currentVersion = readInstalledVersion(pluginDir);
    state = { ...state, status: 'checking', currentVersion, error: '' };

    inflightCheck = (async () => {
      try {
        let release;
        if (typeof fetchRelease === 'function') {
          release = await fetchRelease(slug);
        } else {
          const apiUrl = `https://api.github.com/repos/${slug.owner}/${slug.repo}/releases/latest`;
          try {
            release = await fetchJsonWithProxyFallback(apiUrl, 10_000);
          } catch (err) {
            if (String(err?.message || '') === 'HTTP_RATE_LIMIT') {
              release = await resolveLatestViaRedirect(slug.owner, slug.repo, 10_000);
            } else {
              throw err;
            }
          }
        }

        const latestVersion = normalizeVersion(release?.tag_name || release?.name || '');
        if (!latestVersion) throw new Error('未找到正式 Release 版本');
        const asset = pickReleaseZipAsset(release);
        const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
        const notes = String(release?.body || '').trim().slice(0, 1600);
        state = {
          ...state,
          status: hasUpdate ? 'available' : 'up-to-date',
          currentVersion,
          latestVersion,
          hasUpdate,
          releaseTitle: String(release?.name || `v${latestVersion}`),
          releaseNotes: notes,
          releaseUrl: String(release?.html_url || `https://github.com/${slug.owner}/${slug.repo}/releases/tag/v${latestVersion}`),
          downloadUrl: asset?.url || '',
          assetName: asset?.name || '',
          assetSize: asset?.size || 0,
          assetSha256: asset?.sha256 || '',
          publishedAt: String(release?.published_at || ''),
          checkedAt: Date.now(),
          error: '',
        };
        return getState();
      } catch (err) {
        const msg = String(err?.message || '检查更新失败');
        const friendly = msg === 'HTTP_404'
          ? '仓库尚未发布正式 Release'
          : /abort|timeout/i.test(msg)
            ? '连接 GitHub 超时，请检查网络或代理'
            : msg;
        state = {
          ...state,
          status: 'error',
          currentVersion,
          checkedAt: Date.now(),
          error: friendly,
        };
        return getState();
      } finally {
        inflightCheck = null;
      }
    })();

    return inflightCheck;
  };

  const installUpdate = async () => {
    if (inflightUpdate) return inflightUpdate;
    inflightUpdate = (async () => {
      try {
        if (!state.downloadUrl || !state.hasUpdate) {
          const fresh = await checkForUpdate({ force: true });
          if (fresh.status === 'error') {
            return { ok: false, message: `检查更新失败：${fresh.error}`, state: getState() };
          }
          if (!fresh.hasUpdate) {
            return { ok: true, alreadyLatest: true, message: `当前已是最新版本 v${fresh.currentVersion}`, state: getState() };
          }
        }
        if (!state.downloadUrl) {
          throw new Error('最新 Release 未包含可下载的压缩包');
        }

        state = { ...state, status: 'updating', error: '' };
        const dlDir = mkdtempSync(join(tmpdir(), 'agy-we-dl-'));
        const zipPath = join(dlDir, basename(state.assetName || 'update.zip'));
        try {
          if (typeof downloadAsset === 'function') {
            await downloadAsset(state.downloadUrl, zipPath);
          } else {
            await downloadFileWithProxyFallback(state.downloadUrl, zipPath, 60_000);
          }
          const applied = await applyUpdateFromZip({
            zipPath,
            pluginDir,
            expectedSha256: state.assetSha256,
            expectedPluginName: EXPECTED_PLUGIN_NAME,
          });
          state = {
            ...state,
            status: 'updated',
            currentVersion: applied.version,
            hasUpdate: false,
            hookChanged: Boolean(applied.hookChanged),
            error: '',
          };
          if (typeof onUpdated === 'function') {
            try { onUpdated(applied); } catch {}
          }
          const msg = applied.hookChanged
            ? `已更新至 v${applied.version}，前后端正在热重载（主进程钩子有变更，下次重启完全生效）`
            : `已更新至 v${applied.version}，正在免重启热重载生效...`;
          return {
            ok: true,
            version: applied.version,
            hookChanged: Boolean(applied.hookChanged),
            message: msg,
            state: getState(),
          };
        } finally {
          try { rmSync(dlDir, { recursive: true, force: true }); } catch {}
        }
      } catch (err) {
        state = {
          ...state,
          status: 'error',
          error: (err && err.message) || '更新失败',
        };
        return { ok: false, message: `更新失败：${state.error}`, state: getState() };
      } finally {
        inflightUpdate = null;
      }
    })();
    return inflightUpdate;
  };

  return { getState, checkForUpdate, installUpdate };
}
