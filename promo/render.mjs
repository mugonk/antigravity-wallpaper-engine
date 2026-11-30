#!/usr/bin/env node
/**
 * Multi-worker headless Chrome CDP (stdio pipe) + FFmpeg NVENC promo video renderer.
 * Renders promo/stage.html at 1920x1080 @ 60fps with synced synthesized stereo soundtrack.
 */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STAGE_HTML = path.join(__dirname, "stage.html");
const AUDIO_SCRIPT = path.join(__dirname, "make_audio.py");
const BUILD_DIR = path.join(__dirname, "_build");
const FRAMES_DIR = path.join(BUILD_DIR, "frames");
const PREVIEWS_DIR = path.join(BUILD_DIR, "previews");
const SOUNDTRACK_WAV = path.join(BUILD_DIR, "soundtrack.wav");
const OUTPUT_MP4 = path.join(__dirname, "antigravity-wallpaper-engine-promo.mp4");

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = Number(process.env.PROMO_FPS || 60);
const DURATION = 40.0;
const TOTAL_FRAMES = Math.round(DURATION * FPS);
const WORKERS = Math.max(1, Math.min(4, Number(process.env.PROMO_WORKERS || 4)));
const PREVIEW_ONLY = process.argv.includes("--preview");
const KEY_TIMES = [1.8, 2.6, 8.8, 13.0, 18.6, 21.0, 23.7, 25.2, 26.7, 29.05, 30.2, 31.9, 34.5, 38.4];

function findChrome() {
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("No Chrome/Edge executable found");
}

function findFfmpeg() {
  const candidates = [
    "D:\\JianyingPro\\11.5.0.14471\\ffmpeg.exe",
    "D:\\JianyingPro\\11.3.0.14362\\ffmpeg.exe",
    "C:\\Program Files\\BlueStacks_nxt\\ffmpeg.exe",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return "ffmpeg";
}

function pad6(n) {
  return String(n).padStart(6, "0");
}

function createCdpClient(chromePath) {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-promo-"));
  const proc = spawn(
    chromePath,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu-sandbox",
      "--disable-dev-shm-usage",
      "--hide-scrollbars",
      "--mute-audio",
      "--autoplay-policy=no-user-gesture-required",
      "--allow-file-access-from-files",
      "--remote-debugging-pipe",
      `--user-data-dir=${userDir}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      "--force-device-scale-factor=1",
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe", "pipe", "pipe"] }
  );

  const cdpIn = proc.stdio[3];
  const cdpOut = proc.stdio[4];
  let buf = Buffer.alloc(0);
  let seq = 0;
  const pending = new Map();

  cdpOut.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    let idx;
    while ((idx = buf.indexOf(0)) !== -1) {
      const raw = buf.subarray(0, idx).toString("utf8");
      buf = buf.subarray(idx + 1);
      if (!raw) continue;
      const msg = JSON.parse(raw);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
      }
    }
  });

  const send = (method, params = {}, sessionId = undefined) =>
    new Promise((res, rej) => {
      const id = ++seq;
      pending.set(id, { res, rej });
      const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
      cdpIn.write(JSON.stringify(payload) + "\0");
    });

  const close = async () => {
    try { proc.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 250));
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  };

  return { send, close };
}

async function runWorker(workerIdx, startFrame, endFrame, chromePath, progressState) {
  const client = createCdpClient(chromePath);
  try {
    const { targetInfos } = await client.send("Target.getTargets");
    const page = targetInfos.find((t) => t.type === "page") || (await client.send("Target.createTarget", { url: "about:blank" }));
    const { sessionId } = await client.send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
    await client.send("Page.enable", {}, sessionId);
    await client.send("Runtime.enable", {}, sessionId);
    await client.send(
      "Emulation.setDeviceMetricsOverride",
      { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false },
      sessionId
    );

    const stageUrl = pathToFileURL(STAGE_HTML).href;
    await client.send("Page.navigate", { url: stageUrl }, sessionId);

    // Wait for stage assets & fonts to finish decoding
    for (let tries = 0; tries < 100; tries++) {
      const r = await client.send(
        "Runtime.evaluate",
        { expression: "Boolean(window.__stageReady)", returnByValue: true },
        sessionId
      );
      if (r?.result?.value === true) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    for (let f = startFrame; f < endFrame; f++) {
      const t = f / FPS;
      await client.send(
        "Runtime.evaluate",
        {
          expression: `window.__renderAt(${t.toFixed(6)}); new Promise(r => requestAnimationFrame(() => r(true)))`,
          awaitPromise: true,
        },
        sessionId
      );
      const { data } = await client.send(
        "Page.captureScreenshot",
        { format: "jpeg", quality: 94, fromSurface: true },
        sessionId
      );
      const outFile = path.join(FRAMES_DIR, `f_${pad6(f + 1)}.jpg`);
      fs.writeFileSync(outFile, Buffer.from(data, "base64"));

      progressState.done++;
      if (progressState.done % 120 === 0 || progressState.done === TOTAL_FRAMES) {
        const elapsed = (Date.now() - progressState.t0) / 1000;
        const rate = progressState.done / Math.max(0.1, elapsed);
        const eta = (TOTAL_FRAMES - progressState.done) / Math.max(0.1, rate);
        console.log(
          `[Render] ${progressState.done}/${TOTAL_FRAMES} frames (${((progressState.done / TOTAL_FRAMES) * 100).toFixed(1)}%) | ${rate.toFixed(1)} fps | ETA ${eta.toFixed(1)}s`
        );
      }
    }
  } finally {
    await client.close();
  }
}

async function main() {
  const tStart = Date.now();
  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  fs.mkdirSync(PREVIEWS_DIR, { recursive: true });

  // 1. Synthesize soundtrack
  console.log("[1/4] Synthesizing original stereo soundtrack & UI SFX...");
  execFileSync("python", [AUDIO_SCRIPT, SOUNDTRACK_WAV], { stdio: "inherit" });

  // 2. Render frames across parallel Chrome workers (or preview keyframes only)
  const chromePath = findChrome();
  if (PREVIEW_ONLY) {
    console.log(`[Preview] Capturing ${KEY_TIMES.length} keyframe previews...`);
    const client = createCdpClient(chromePath);
    try {
      const { targetInfos } = await client.send("Target.getTargets");
      const page = targetInfos.find((t) => t.type === "page") || (await client.send("Target.createTarget", { url: "about:blank" }));
      const { sessionId } = await client.send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
      await client.send("Page.enable", {}, sessionId);
      await client.send("Runtime.enable", {}, sessionId);
      await client.send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false }, sessionId);
      await client.send("Page.navigate", { url: pathToFileURL(STAGE_HTML).href }, sessionId);
      for (let k = 0; k < 100; k++) {
        const r = await client.send("Runtime.evaluate", { expression: "Boolean(window.__stageReady)", returnByValue: true }, sessionId);
        if (r?.result?.value === true) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      for (const kt of KEY_TIMES) {
        await client.send("Runtime.evaluate", { expression: `window.__renderAt(${kt.toFixed(4)}); new Promise(r => requestAnimationFrame(() => r(true)))`, awaitPromise: true }, sessionId);
        const { data } = await client.send("Page.captureScreenshot", { format: "jpeg", quality: 92, fromSurface: true }, sessionId);
        fs.writeFileSync(path.join(PREVIEWS_DIR, `t_${kt.toFixed(2)}s.jpg`), Buffer.from(data, "base64"));
      }
      console.log(`PREVIEW_OK ${PREVIEWS_DIR}`);
    } finally {
      await client.close();
    }
    return;
  }

  console.log(`[2/4] Rendering ${TOTAL_FRAMES} frames (${WIDTH}x${HEIGHT} @ ${FPS}fps) with ${WORKERS} parallel Chrome workers...`);
  const progressState = { done: 0, t0: Date.now() };
  const chunk = Math.ceil(TOTAL_FRAMES / WORKERS);
  const jobs = [];
  for (let w = 0; w < WORKERS; w++) {
    const s = w * chunk;
    const e = Math.min(TOTAL_FRAMES, s + chunk);
    if (s < e) jobs.push(runWorker(w, s, e, chromePath, progressState));
  }
  await Promise.all(jobs);

  // 3. Copy representative scene keyframes for visual inspection
  console.log("[3/4] Saving scene keyframe previews...");
  for (const kt of KEY_TIMES) {
    const fIdx = Math.min(TOTAL_FRAMES, Math.max(1, Math.round(kt * FPS)));
    const src = path.join(FRAMES_DIR, `f_${pad6(fIdx)}.jpg`);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(PREVIEWS_DIR, `t_${kt.toFixed(2)}s.jpg`));
    }
  }

  // 4. Encode MP4 with FFmpeg (NVENC H.264 High -> fallback h264_mf)
  const ffmpeg = findFfmpeg();
  console.log(`[4/4] Encoding MP4 via ${ffmpeg}...`);
  const encConfigs = [
    ["-c:v", "h264_nvenc", "-preset", "p6", "-rc", "vbr", "-cq", "18", "-b:v", "14M", "-maxrate", "22M", "-bufsize", "28M"],
    ["-c:v", "h264_mf", "-b:v", "14M"],
  ];

  let encoded = false;
  for (const vArgs of encConfigs) {
    try {
      execFileSync(
        ffmpeg,
        [
          "-y",
          "-hide_banner",
          "-loglevel", "warning",
          "-framerate", String(FPS),
          "-i", path.join(FRAMES_DIR, "f_%06d.jpg"),
          "-i", SOUNDTRACK_WAV,
          ...vArgs,
          "-pix_fmt", "yuv420p",
          "-c:a", "aac",
          "-b:a", "192k",
          "-ar", "48000",
          "-movflags", "+faststart",
          "-shortest",
          OUTPUT_MP4,
        ],
        { stdio: "inherit" }
      );
      encoded = true;
      break;
    } catch (err) {
      console.warn(`Encoder ${vArgs[1]} failed, trying fallback...`, err.message);
    }
  }
  if (!encoded) throw new Error("All FFmpeg H.264 encoders failed");

  // Clean up heavy frame cache after successful encode
  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });

  const sizeMB = (fs.statSync(OUTPUT_MP4).size / (1024 * 1024)).toFixed(2);
  const totalSec = ((Date.now() - tStart) / 1000).toFixed(1);
  console.log(`\nDONE! Video rendered to: ${OUTPUT_MP4} (${sizeMB} MB) in ${totalSec}s`);
}

main().catch((err) => {
  console.error("RENDER_FAILED:", err);
  process.exit(1);
});
