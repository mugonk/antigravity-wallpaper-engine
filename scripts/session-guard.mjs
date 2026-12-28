#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkAsarStatus, patchAsar } from './patch-asar.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const SYNC_SHORTCUTS_PS1 = path.join(__dirname, 'sync-shortcuts.ps1');

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { data += chunk; });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(''));
    setTimeout(() => resolve(data), 400);
  });
}

function trySyncShortcuts() {
  if (process.platform !== 'win32' || !fs.existsSync(SYNC_SHORTCUTS_PS1)) return false;
  try {
    execFileSync(
      'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SYNC_SHORTCUTS_PS1],
      { stdio: 'ignore', windowsHide: true, timeout: 2500 }
    );
    return true;
  } catch {
    return false;
  }
}

async function main() {
  await readStdin();
  try {
    const asar = checkAsarStatus();
    if (asar.exists && !asar.wePatched) {
      const ver = asar.appVersion || '新版本';
      const cmdPath = path.join(PLUGIN_ROOT, 'scripts', '应用壁纸插件并重启.cmd');
      let autoHealed = false;
      try {
        const res = patchAsar();
        if (res && res.ok) {
          autoHealed = true;
          trySyncShortcuts();
        }
      } catch {}

      const msg = autoHealed
        ? [
            `> [!TIP]`,
            `> **Antigravity 壁纸引擎已自动修复官方更新（${ver}）后的钩子丢失**：已静默补回 \`app.asar\` 引导钩子并同步自愈快捷方式。`,
            `> 请**完全退出并重新打开一次 Antigravity**（或直接双击 \`${cmdPath}\`）即可立即恢复壁纸与液态玻璃。`,
          ].join('\n')
        : [
            `> [!NOTE]`,
            `> **Antigravity 壁纸引擎插件检测到 \`app.asar\`（${ver}）尚未挂载壁纸钩子**（可能刚完成官方自动更新）。`,
            `> 完全退出后通过桌面/开始菜单图标重新打开即可自动补回，或直接双击运行：\`${cmdPath}\``,
          ].join('\n');

      process.stdout.write(JSON.stringify({
        injectSteps: [{ systemMessage: { systemMessage: '', metadata: { user_markdown: msg } } }],
      }) + '\n');
      return;
    }
  } catch {}
  process.stdout.write('{}\n');
}

main();
