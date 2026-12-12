import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [url, out, wStr, hStr, mobileStr, stableStr, hideStr] = process.argv.slice(2);
const hideImages = hideStr === 'hideimg';
const W = Number(wStr || 1440), H = Number(hStr || 900);
const mobile = mobileStr === 'mobile';
const stable = stableStr === 'stable';
const port = 9300 + Math.floor(Math.random() * 500);
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'shot-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--hide-scrollbars', '--force-device-scale-factor=1',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank',
], { stdio: 'ignore' });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function targetWs() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await r.json();
      const t = list.find((x) => x.type === 'page');
      if (t) return t.webSocketDebuggerUrl;
    } catch {}
    await wait(200);
  }
  throw new Error('no CDP target');
}

const ws = new WebSocket(await targetWs());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
const cmd = (method, params = {}) => new Promise((resolve, reject) => {
  const mid = ++id;
  pending.set(mid, (m) => (m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)));
  ws.send(JSON.stringify({ id: mid, method, params }));
});

await cmd('Page.enable');
await cmd('Runtime.enable');
await cmd('Emulation.setDeviceMetricsOverride', {
  width: W, height: H, deviceScaleFactor: mobile ? 2 : 1, mobile,
  screenWidth: W, screenHeight: H,
});
if (mobile) await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

await cmd('Page.navigate', { url });
for (let i = 0; i < 40; i++) {
  const { result } = await cmd('Runtime.evaluate', {
    expression: 'document.readyState', returnByValue: true,
  });
  if (result.value === 'complete') break;
  await wait(250);
}
await wait(1500);
await cmd('Runtime.evaluate', {
  expression: 'Promise.race([Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))), new Promise(r => setTimeout(r, 5000))])',
  awaitPromise: true, returnByValue: true,
});
// scroll through to trigger AOS/lazy content
let total = 0;
for (let pass = 0; pass < 3; pass++) {
  const { result } = await cmd('Runtime.evaluate', {
    expression: 'Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)', returnByValue: true,
  });
  total = result.value || 3000;
  for (let y = 0; y < total; y += Math.round(H * 0.7)) {
    await cmd('Runtime.evaluate', { expression: `window.scrollTo(0,${y});`, returnByValue: true });
    await wait(140);
  }
  await wait(400);
}
await cmd('Runtime.evaluate', { expression: 'window.scrollTo(0,0);', returnByValue: true });
await wait(900);
if (stable) {
  await cmd('Runtime.evaluate', {
    expression: `(() => {
      const s = document.createElement('style');
      s.textContent = '*{animation:none!important;transition:none!important;caret-color:transparent!important}[data-aos]{opacity:1!important;transform:none!important}.marquee-track,.award-track,.uc-track{transform:translateX(0)!important}#loginModal.lm-backdrop.open{opacity:0!important;pointer-events:none!important}' + (hideImages ? 'img{visibility:hidden!important}' : '');
      document.head.appendChild(s);
      document.querySelectorAll('video').forEach(v => { try { v.pause(); v.currentTime = 0; } catch {} });
      document.querySelectorAll('img').forEach(i => { i.loading = 'eager'; if (i.dataset && i.dataset.src) i.src = i.dataset.src; });
      window.scrollTo(0, 0);
    })()`,
  });
  await cmd('Runtime.evaluate', {
    expression: 'Promise.race([Promise.all([...document.images].map(i => i.decode().catch(() => 0))), new Promise(r => setTimeout(r, 5000))])',
    awaitPromise: true, returnByValue: true,
  });
  await wait(600);
}
const { result: finalH } = await cmd('Runtime.evaluate', {
  expression: 'Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)', returnByValue: true,
});
total = finalH.value || total;
await cmd('Emulation.setDeviceMetricsOverride', {
  width: W, height: Math.min(total, 20000), deviceScaleFactor: mobile ? 2 : 1, mobile,
  screenWidth: W, screenHeight: Math.min(total, 20000),
});
await wait(600);
const shot = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, fromSurface: true });
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.writeFile(out, Buffer.from(shot.data, 'base64'));
console.log('saved', out, 'height', total);
ws.close();
chrome.kill('SIGKILL');
await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
process.exit(0);
