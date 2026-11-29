#!/usr/bin/env node
/**
 * 透過原生 Chrome DevTools Protocol + ffmpeg 錄製「白天到黑夜 360° 展示」MP4 影片
 * 輸出：
 *  1. ./guiyang-jiaxiulou-360-day-night.mp4
 *  2. ./public/videos/guiyang-360-showcase.mp4（供 3D 場景內 LED 顯示屏直接點播）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TARGET_URL = 'http://127.0.0.1:5173/?record=1';
const CDP_PORT = 9229;
const TOTAL_FRAMES = 300; // 30fps × 10 秒，完整 360°＋黎明到深夜
const FPS = 30;
const TMP_DIR = '/tmp/guiyang-360-frames';
const OUT_ROOT = path.resolve(process.cwd(), 'guiyang-jiaxiulou-360-day-night.mp4');
const OUT_PUBLIC = path.resolve(process.cwd(), 'public/videos/guiyang-360-showcase.mp4');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForCdpTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error('無法連線至 Chrome DevTools Protocol');
}

function createCdpClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let seq = 1;
    const pending = new Map();

    ws.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          const id = seq++;
          return new Promise((res, rej) => {
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        close() {
          ws.close();
        }
      });
    });

    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });

    ws.addEventListener('error', (err) => reject(err));
  });
}

async function main() {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(OUT_PUBLIC), { recursive: true });

  console.log('啟動 Headless Chrome 進行 360° 晝夜逐幀渲染…');
  const chrome = spawn(
    CHROME_BIN,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      '--window-size=1280,720',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--user-data-dir=/tmp/guiyang-chrome-rec-profile',
      TARGET_URL
    ],
    { stdio: 'ignore' }
  );

  let client;
  try {
    const wsUrl = await waitForCdpTarget();
    client = await createCdpClient(wsUrl);
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false
    });

    // 等待 3D 場景與 __TWIN_RECORDER__ 初始化完成
    let ready = false;
    for (let i = 0; i < 60; i++) {
      const evalRes = await client.send('Runtime.evaluate', {
        expression: 'Boolean(window.__TWIN_RECORDER__)',
        returnByValue: true
      });
      if (evalRes.result?.value === true) {
        ready = true;
        break;
      }
      await sleep(250);
    }
    if (!ready) throw new Error('等待 3D 場景初始化逾時');
    await sleep(600);

    console.log(`開始擷取 ${TOTAL_FRAMES} 幀（1280×720 @ ${FPS}fps）…`);
    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const p = f / (TOTAL_FRAMES - 1);
      // 完整 360° 旋轉
      const angleRad = Math.PI * 0.25 + p * Math.PI * 2;
      // 時間由黎明 6.2 → 正午 13.0 → 黃昏 18.4 → 深夜 22.4 平滑推進
      const hour = 6.2 + p * 16.2;
      const elapsedSec = f / FPS;

      await client.send('Runtime.evaluate', {
        expression: `window.__TWIN_RECORDER__.setShowcaseFrame(${hour.toFixed(4)}, ${angleRad.toFixed(5)}, ${elapsedSec.toFixed(4)})`,
        returnByValue: true
      });

      const shot = await client.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 90
      });
      const framePath = path.join(TMP_DIR, `frame_${String(f).padStart(4, '0')}.jpg`);
      fs.writeFileSync(framePath, Buffer.from(shot.data, 'base64'));

      if ((f + 1) % 60 === 0) {
        console.log(`進度：${f + 1} / ${TOTAL_FRAMES} 幀`);
      }
    }

    console.log('使用 ffmpeg 壓製 H.264 MP4 影片…');
    await new Promise((resolve, reject) => {
      const ff = spawn(
        'ffmpeg',
        [
          '-y',
          '-framerate',
          String(FPS),
          '-i',
          path.join(TMP_DIR, 'frame_%04d.jpg'),
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-crf',
          '19',
          '-movflags',
          '+faststart',
          OUT_ROOT
        ],
        { stdio: 'pipe' }
      );
      let stderr = '';
      ff.stderr.on('data', (d) => (stderr += d.toString()));
      ff.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg 失敗 (code ${code}): ${stderr.slice(-300)}`));
      });
    });

    fs.copyFileSync(OUT_ROOT, OUT_PUBLIC);
    const sizeMB = (fs.statSync(OUT_ROOT).size / 1024 / 1024).toFixed(2);
    console.log(`完成！已產出影片（${sizeMB} MB）：`);
    console.log(` - ${OUT_ROOT}`);
    console.log(` - ${OUT_PUBLIC}`);
  } finally {
    if (client) client.close();
    chrome.kill('SIGTERM');
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
